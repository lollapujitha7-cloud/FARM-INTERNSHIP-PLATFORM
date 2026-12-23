
import json
import math
import random
import cv2
import numpy as np
import rclpy
from rclpy.node import Node
from std_msgs.msg import String


class FarmMultiRobotSystem(Node):

    def __init__(self):
        super().__init__('farm_multi_robot_system')

        # Publishers (UAV & Rover -> React Dashboard)
        self.telemetry_pub = self.create_publisher(String, '/drone/telemetry', 10)
        self.alert_pub = self.create_publisher(String, '/drone/disease_alert', 10)

        # Subscribers (React Dashboard -> UAV & Rover)
        self.command_sub = self.create_subscription(
            String, '/drone/command', self.command_callback, 10
        )

        # Home Base (Ongole / Yendluru Agricultural Belt, AP)
        self.home_lat = 15.5120
        self.home_lon = 80.0150

        # Aerial UAV State
        self.lat = self.home_lat
        self.lon = self.home_lon
        self.altitude = 0.0
        self.target_altitude = 0.0
        self.battery = 100.0
        self.status = 'LANDED'

        # Ground Rover State
        self.rover_lat = self.home_lat
        self.rover_lon = self.home_lon
        self.rover_status = 'IDLE'
        self.spray_queue = []
        self.spray_timer = 0
        self.auto_spray = True

        # Default Survey Waypoints (Overridden when clicking on the map)
        self.waypoints = [
            (15.5130, 80.0150),
            (15.5130, 80.0165),
            (15.5140, 80.0165),
            (15.5140, 80.0150),
        ]
        self.current_wp = 0
        self.alert_counter = 0

        self.timer = self.create_timer(0.1, self.update_physics)
        self.get_logger().info('FarmIntern UAV + OpenCV Spot-Filter + Rover Node Ready.')

    def analyze_crop_with_opencv(self, scenario):
        """
        Differentiates between:
        1. 'HEALTHY'  -> Lush green canopy
        2. 'DRY'      -> Uniform harvest-ready/dried leaves (False-positive filter)
        3. 'INFECTED' -> Scattered irregular yellow/brown lesions surrounded by green tissue
        """
        frame = np.full((120, 120, 3), (34, 139, 34), dtype=np.uint8)

        if scenario == 'DRY':
            # Uniform golden-yellow harvest-ready/dried patch covering >60% of canopy
            cv2.rectangle(frame, (10, 10), (110, 110), (0, 210, 240), -1)
        elif scenario == 'INFECTED':
            # Multiple distinct irregular fungal blight lesions on green leaves
            spots = [(30, 35, 11), (75, 40, 13), (50, 85, 12), (88, 82, 9)]
            for (cx, cy, r) in spots:
                cv2.circle(frame, (cx, cy), r, (0, 200, 255), -1)

        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        yellow_mask = cv2.inRange(hsv, (15, 90, 90), (35, 255, 255))

        total_pixels = 120 * 120
        yellow_ratio = (cv2.countNonZero(yellow_mask) / total_pixels) * 100

        # Find separate yellow regions (contours) to distinguish scattered spots vs uniform drying
        contours, _ = cv2.findContours(yellow_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        spot_count = len([c for c in contours if cv2.contourArea(c) > 40])

        # Filter Rule: Uniform large yellow sheet (>45% or 1 huge patch) = Dried/Ripe Crop (Ignore)
        if yellow_ratio > 45.0 or (yellow_ratio > 20.0 and spot_count == 1):
            return 'DRY_IGNORED', round(yellow_ratio, 1), 91

        # Scattered multiple lesions (2+ spots, 4%-45% area) = Fungal Leaf Blight
        if spot_count >= 2 and 4.0 <= yellow_ratio <= 45.0:
            confidence = min(98, int(72 + spot_count * 5))
            return 'INFECTED', round(yellow_ratio, 1), confidence

        return 'HEALTHY', round(yellow_ratio, 1), 95

    def command_callback(self, msg):
        raw = msg.data.strip()
        if raw.startswith('{'):
            data = json.loads(raw)
            cmd = data.get('action', '').upper()
            if data.get('waypoints'):
                self.waypoints = [(pt[0], pt[1]) for pt in data['waypoints']]
            if 'autoSpray' in data:
                self.auto_spray = bool(data['autoSpray'])
        else:
            cmd = raw.upper()

        if cmd == 'TAKEOFF' and self.status == 'LANDED':
            self.status = 'TAKING_OFF'
            self.target_altitude = 15.0
        elif cmd == 'LAND':
            self.status = 'LANDING'
            self.target_altitude = 0.0
        elif cmd == 'MISSION' and self.altitude >= 14.0:
            self.status = 'MISSION'
            self.current_wp = 0
        elif cmd == 'RTL':
            self.status = 'RTL'
        elif cmd == 'DISPATCH_ROVER' and len(self.spray_queue) > 0:
            if self.rover_status in ['IDLE', 'RETURNING']:
                self.rover_status = 'MOVING_TO_CROP'

    def move_towards(self, cur_lat, cur_lon, target_lat, target_lon, speed):
        dlat = target_lat - cur_lat
        dlon = target_lon - cur_lon
        dist = math.hypot(dlat, dlon)
        if dist < speed:
            return target_lat, target_lon, True
        return cur_lat + (dlat / dist) * speed, cur_lon + (dlon / dist) * speed, False

    def update_physics(self):
        # 1. Drone Flight Physics
        if self.status == 'TAKING_OFF':
            self.altitude = min(self.target_altitude, self.altitude + 0.5)
            if self.altitude >= self.target_altitude:
                self.status = 'HOVERING'

        elif self.status == 'LANDING':
            self.altitude = max(0.0, self.altitude - 0.5)
            if self.altitude <= 0.0:
                self.status = 'LANDED'

        elif self.status == 'MISSION':
            wp_lat, wp_lon = self.waypoints[self.current_wp]
            self.lat, self.lon, reached = self.move_towards(
                self.lat, self.lon, wp_lat, wp_lon, speed=0.00008
            )
            if reached:
                scenario = random.choice(['INFECTED', 'DRY', 'INFECTED', 'HEALTHY'])
                classification, area_pct, confidence = self.analyze_crop_with_opencv(scenario)

                if classification in ['INFECTED', 'DRY_IGNORED']:
                    self.alert_counter += 1
                    is_infected = (classification == 'INFECTED')
                    event = {
                        'id': self.alert_counter,
                        'lat': round(self.lat, 6),
                        'lon': round(self.lon, 6),
                        'classification': classification,
                        'disease': 'Fungal Leaf Blight' if is_infected else 'Dry / Harvest-Ready Foliage',
                        'severity': f'{area_pct}% Area | {confidence}% Conf.',
                        'requiresSpray': is_infected,
                        'treated': False
                    }
                    if is_infected:
                        self.spray_queue.append(event)
                        if self.auto_spray and self.rover_status in ['IDLE', 'RETURNING']:
                            self.rover_status = 'MOVING_TO_CROP'

                    out_msg = String()
                    out_msg.data = json.dumps(event)
                    self.alert_pub.publish(out_msg)

                self.current_wp += 1
                if self.current_wp >= len(self.waypoints):
                    self.status = 'RTL'

        elif self.status == 'RTL':
            self.lat, self.lon, reached_home = self.move_towards(
                self.lat, self.lon, self.home_lat, self.home_lon, speed=0.00008
            )
            if reached_home:
                self.status = 'LANDING'
                self.target_altitude = 0.0

        # Battery Drain + 20% Low-Battery Auto-RTL Failsafe
        if self.status != 'LANDED':
            self.battery = max(0.0, round(self.battery - 0.1, 1))
            if self.battery <= 20.0 and self.status in ['HOVERING', 'MISSION']:
                self.status = 'RTL'
        else:
            self.battery = min(100.0, round(self.battery + 0.5, 1))

        # 2. Ground Rover Targeted Spraying Physics
        if self.rover_status == 'MOVING_TO_CROP':
            if len(self.spray_queue) > 0:
                target = self.spray_queue[0]
                self.rover_lat, self.rover_lon, reached = self.move_towards(
                    self.rover_lat, self.rover_lon, target['lat'], target['lon'], speed=0.00005
                )
                if reached:
                    self.rover_status = 'SPRAYING'
                    self.spray_timer = 15
            else:
                self.rover_status = 'RETURNING'

        elif self.rover_status == 'SPRAYING':
            self.spray_timer -= 1
            if self.spray_timer <= 0:
                completed = self.spray_queue.pop(0)
                completed['treated'] = True
                done_msg = String()
                done_msg.data = json.dumps(completed)
                self.alert_pub.publish(done_msg)

                if len(self.spray_queue) > 0:
                    self.rover_status = 'MOVING_TO_CROP'
                else:
                    self.rover_status = 'RETURNING'

        elif self.rover_status == 'RETURNING':
            self.rover_lat, self.rover_lon, home_reached = self.move_towards(
                self.rover_lat, self.rover_lon, self.home_lat, self.home_lon, speed=0.00005
            )
            if home_reached:
                self.rover_status = 'IDLE'

        # Publish Telemetry
        telemetry = {
            'status': self.status,
            'lat': round(self.lat, 6),
            'lon': round(self.lon, 6),
            'altitude': round(self.altitude, 1),
            'battery': round(self.battery, 1),
            'waypoint': f'{self.current_wp + 1}/{len(self.waypoints)}' if self.status == 'MISSION' else 'N/A',
            'roverLat': round(self.rover_lat, 6),
            'roverLon': round(self.rover_lon, 6),
            'roverStatus': self.rover_status,
            'pendingAlerts': len(self.spray_queue)
        }
        msg = String()
        msg.data = json.dumps(telemetry)
        self.telemetry_pub.publish(msg)


def main():
    rclpy.init()
    node = FarmMultiRobotSystem()
    rclpy.spin(node)
    node.destroy_node()
    rclpy.shutdown()


if __name__ == '__main__':
    main()
