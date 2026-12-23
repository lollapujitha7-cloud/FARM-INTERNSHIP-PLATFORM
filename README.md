# Farm Internship Platform

A web-based platform that connects students, farmers, and colleges to simplify agricultural internship management.

The Farm Internship Platform provides a centralized environment for discovering internship opportunities, managing applications, coordinating internship activities, and monitoring student progress.

## Overview

Agricultural internships provide students with practical field experience, but coordinating opportunities, applications, and progress across students, farmers, and colleges can be challenging.

The Farm Internship Platform aims to streamline this process through a role-based web application that brings the major participants together.

## Key Features

- **Student Module** — Explore internship opportunities, view internship details, and manage applications and internship activities.
- **Farmer Module** — Create and manage internship opportunities and review student applications.
- **College Module** — Monitor student internship participation and progress.
- **Admin Module** — Provide platform-level management through a restricted administrative interface.
- **Communication** — Support coordination and communication between platform participants.
- **Responsive Interface** — Provide a consistent experience across desktop and mobile devices.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Python, FastAPI |
| Database | SQLite for local development; PostgreSQL configuration supported |
| API | RESTful APIs |
| Authentication | Token-based authentication |
| Version Control | Git and GitHub |
| Deployment | Docker |

## Project Structure

```text
FARM-INTERNSHIP-PLATFORM/
├── backend/
│   ├── app/
│   │   ├── models/
│   │   ├── auth.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── main.py
│   │   └── recommender.py
│   ├── scripts/
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── public/
│   ├── src/
│   ├── package.json
│   └── .env.example
├── Dockerfile
├── package.json
└── README.md
```

## Getting Started

Follow these instructions to run the project locally.

### Prerequisites

Install the following:

- Python 3.10 or later
- Node.js and npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/ShaikSameera-design/FARM-INTERNSHIP-PLATFORM.git
cd FARM-INTERNSHIP-PLATFORM
```

### 2. Configure the Backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

Create the environment configuration file:

```bash
cp .env.example .env
```

Review `backend/.env` and configure the database connection and application settings for your environment.

For local development, configure the application to use its SQLite database. For PostgreSQL, provide a valid database URL and ensure the database is available.

### 3. Start the Backend

From the `backend` directory, run:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The backend API will be available at:

- API: `http://127.0.0.1:8000`
- API documentation: `http://127.0.0.1:8000/docs`
- Health endpoint: `http://127.0.0.1:8000/api/health`

### 4. Configure and Start the Frontend

Open a second terminal from the project root:

```bash
cd frontend
npm install
npm run dev
```

The frontend will be available at:

`http://localhost:5173`

## Administrator Setup

Administrative accounts should be created using the backend's administrator setup script.

From the `backend` directory, with the virtual environment activated:

```bash
python scripts/create_admin.py
```

Follow the prompts to provide the administrator's email, name, and password.

Administrator access is restricted and is not intended to be available through public registration.

**Security note:** Do not commit real passwords, application secrets, database credentials, or environment files to the repository. Use the provided `.env.example` files as configuration templates.

## Running Tests

The backend includes automated tests.

From the `backend` directory, install the development dependencies:

```bash
pip install -r requirements-dev.txt
```

Then run:

```bash
pytest
```

## Docker

The repository includes a Dockerfile for containerized deployment.

Build the image from the project root:

```bash
docker build -t farm-internship-platform .
```

Configure the required production environment variables before running the container. Use a secure application secret, a production database, and appropriate frontend and backend settings.

Refer to the deployment configuration and environment example files for the settings required by your environment.

## Future Improvements

Potential improvements include:

- Enhanced internship recommendation capabilities
- Additional reporting and analytics
- Improved communication and notification workflows
- Expanded deployment and monitoring support
- Additional automated test coverage

## Contributing

Contributions, suggestions, and bug reports are welcome.

When contributing:

1. Create a branch for your changes.
2. Keep changes focused and well documented.
3. Test the affected functionality.
4. Submit a pull request with a clear description.

## License

A license has not yet been specified for this repository.

## Project Repository

[Farm Internship Platform — GitHub](https://github.com/ShaikSameera-design/FARM-INTERNSHIP-PLATFORM)

---

## FieldCommand — Autonomous UAV & Ground Rover GCS (ROS 2 Integration)

**FieldCommand** extends the FarmIntern Farmer Portal with a real-time, web-based Ground Control Station (GCS) for precision crop scouting and targeted pesticide spraying.

### Key Robotics & Vision Capabilities
* **Click-to-Define Satellite Survey:** Farmers click directly on Esri satellite farmland plots to set custom survey waypoints without needing flight-planning expertise.
* **False-Positive Crop Filtering (OpenCV):** Uses HSV masking and contour shape analysis (`cv2.findContours`) to separate scattered **Fungal Leaf Blight** lesions (dispatches rover) from uniform **Dry / Harvest-Ready Foliage** (ignored to prevent chemical waste).
* **Multi-Robot FIFO Coordination:** Detected blight coordinates are queued for an autonomous ground rover (`RVR`) that navigates to each flagged zone, executes targeted treatment, and updates live status pills (`PENDING SPRAY` -> `TREATED`).
* **Safety Failsafes:** Continuous in-flight battery modeling with automatic Return-to-Launch (`RTL`) triggered at `<= 20%` battery.

### Running the Full Robotics + Web Stack Locally
1. **Start ROS 2 WebSocket Bridge:** `ros2 launch rosbridge_server rosbridge_websocket_launch.xml`
2. **Start Multi-Robot & OpenCV Node:** `python3 ros2_gcs/drone_sim.py`
3. **Start FastAPI Backend:** `cd backend && source venv/bin/activate && uvicorn app.main:app --reload --port 8000`
4. **Start React Frontend:** `cd frontend && npm run dev`
