"""
ConstructionSaaS Backend - FastAPI Multi-tenant Platform
Production-ready with JWT, RBAC, WebSocket, PDF export
"""
import os
import json
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional, List, Dict, Any
from contextlib import asynccontextmanager

from fastapi import (
    FastAPI, HTTPException, Depends, status, UploadFile, 
    File, WebSocket, WebSocketDisconnect, Request, Response
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, FileResponse, StreamingResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy import create_engine, Column, String, Integer, Float, Boolean, DateTime, ForeignKey, Text, func, and_, or_
from sqlalchemy.orm import sessionmaker, Session, relationship, declarative_base
from sqlalchemy.pool import StaticPool
from pydantic import BaseModel, Field, ConfigDict
from passlib.context import CryptContext
from jose import jwt, JWTError
import structlog
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import cm
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, PageBreak
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from io import BytesIO

# ═══════════════════════════════════════════════════════════════════════
# CONFIGURATION
# ═══════════════════════════════════════════════════════════════════════

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./construction.db")
SECRET_KEY = os.getenv("SECRET_KEY", secrets.token_urlsafe(64))
REFRESH_SECRET = os.getenv("REFRESH_SECRET", secrets.token_urlsafe(64))
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "120"))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "./uploads"))
FRONTEND_DIR = Path(os.getenv("FRONTEND_DIR", "."))
ALGORITHM = "HS256"

UPLOAD_DIR.mkdir(exist_ok=True)

logger = structlog.get_logger()
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security = HTTPBearer()

# ═══════════════════════════════════════════════════════════════════════
# DATABASE SETUP
# ═══════════════════════════════════════════════════════════════════════

if "sqlite" in DATABASE_URL:
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool
    )
else:
    engine = create_engine(DATABASE_URL, pool_pre_ping=True)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# ═══════════════════════════════════════════════════════════════════════
# MODELS
# ═══════════════════════════════════════════════════════════════════════

class Tenant(Base):
    __tablename__ = "tenants"
    id = Column(String(36), primary_key=True)
    name = Column(String(255), nullable=False)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    plan = Column(String(50), default="starter")
    max_users = Column(Integer, default=10)
    max_projects = Column(Integer, default=5)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    
    users = relationship("User", back_populates="tenant", cascade="all, delete-orphan")
    projects = relationship("Project", back_populates="tenant", cascade="all, delete-orphan")

class User(Base):
    __tablename__ = "users"
    id = Column(String(36), primary_key=True)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    email = Column(String(255), nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    first_name = Column(String(100), nullable=False)
    last_name = Column(String(100), nullable=False)
    role = Column(String(50), default="observateur")
    phone = Column(String(50), nullable=True)
    is_active = Column(Boolean, default=True)
    last_login = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    
    tenant = relationship("Tenant", back_populates="users")
    audit_logs = relationship("AuditLog", back_populates="user", cascade="all, delete-orphan")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")

class Project(Base):
    __tablename__ = "projects"
    id = Column(String(36), primary_key=True)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    client_name = Column(String(255), nullable=True)
    location = Column(String(500), nullable=True)
    start_date = Column(DateTime, nullable=True)
    end_date = Column(DateTime, nullable=True)
    budget_previsionnel = Column(Float, default=0.0)
    status = Column(String(50), default="planification")
    progress_percent = Column(Float, default=0.0)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
    
    tenant = relationship("Tenant", back_populates="projects")
    teams = relationship("Team", back_populates="project", cascade="all, delete-orphan")
    incidents = relationship("Incident", back_populates="project", cascade="all, delete-orphan")
    photos = relationship("Photo", back_populates="project", cascade="all, delete-orphan")
    budget_lines = relationship("BudgetLine", back_populates="project", cascade="all, delete-orphan")
    tasks = relationship("Task", back_populates="project", cascade="all, delete-orphan")

class Team(Base):
    __tablename__ = "teams"
    id = Column(String(36), primary_key=True)
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    company_name = Column(String(255), nullable=False)
    specialty = Column(String(255), nullable=True)
    contact_name = Column(String(255), nullable=True)
    contact_phone = Column(String(50), nullable=True)
    contact_email = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    
    project = relationship("Project", back_populates="teams")
    members = relationship("TeamMember", back_populates="team", cascade="all, delete-orphan")

class TeamMember(Base):
    __tablename__ = "team_members"
    id = Column(String(36), primary_key=True)
    team_id = Column(String(36), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    role = Column(String(255), nullable=True)
    phone = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    
    team = relationship("Team", back_populates="members")

class Incident(Base):
    __tablename__ = "incidents"
    id = Column(String(36), primary_key=True)
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(500), nullable=False)
    description = Column(Text, nullable=True)
    severity = Column(String(50), nullable=False)
    status = Column(String(50), default="ouvert")
    location_detail = Column(String(500), nullable=True)
    occurred_at = Column(DateTime, nullable=False)
    injury_count = Column(Integer, default=0)
    damage_estimate = Column(Float, default=0.0)
    resolution_notes = Column(Text, nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
    
    project = relationship("Project", back_populates="incidents")

class Photo(Base):
    __tablename__ = "photos"
    id = Column(String(36), primary_key=True)
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    url = Column(String(1000), nullable=False)
    caption = Column(String(500), nullable=True)
    location_tag = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    
    project = relationship("Project", back_populates="photos")

class BudgetLine(Base):
    __tablename__ = "budget_lines"
    id = Column(String(36), primary_key=True)
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    label = Column(String(500), nullable=False)
    category = Column(String(100), nullable=False)
    amount_previsionnel = Column(Float, nullable=False)
    amount_reel = Column(Float, default=0.0)
    invoice_ref = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
    
    project = relationship("Project", back_populates="budget_lines")

class Task(Base):
    __tablename__ = "tasks"
    id = Column(String(36), primary_key=True)
    project_id = Column(String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(500), nullable=False)
    description = Column(Text, nullable=True)
    assigned_team = Column(String(255), nullable=True)
    start_date = Column(DateTime, nullable=True)
    end_date = Column(DateTime, nullable=True)
    status = Column(String(50), default="a_faire")
    priority = Column(String(50), default="moyenne")
    progress_percent = Column(Float, default=0.0)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
    
    project = relationship("Project", back_populates="tasks")

class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(String(36), primary_key=True)
    tenant_id = Column(String(36), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action = Column(String(50), nullable=False)
    resource_type = Column(String(100), nullable=False)
    resource_id = Column(String(36), nullable=True)
    details = Column(Text, nullable=True)
    ip_address = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)
    
    user = relationship("User", back_populates="audit_logs")

class Notification(Base):
    __tablename__ = "notifications"
    id = Column(String(36), primary_key=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(500), nullable=False)
    message = Column(Text, nullable=True)
    type = Column(String(50), default="info")
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)
    
    user = relationship("User", back_populates="notifications")

# ═══════════════════════════════════════════════════════════════════════
# PYDANTIC SCHEMAS
# ═══════════════════════════════════════════════════════════════════════

class TenantBase(BaseModel):
    name: str
    slug: str
    plan: str = "starter"
    max_users: int = 10
    max_projects: int = 5

class TenantCreate(TenantBase):
    pass

class TenantOut(TenantBase):
    id: str
    is_active: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class UserBase(BaseModel):
    email: str
    first_name: str
    last_name: str
    role: str = "observateur"
    phone: Optional[str] = None

class UserCreate(UserBase):
    password: str

class UserOut(UserBase):
    id: str
    tenant_id: str
    is_active: bool
    last_login: Optional[datetime] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class ProjectBase(BaseModel):
    name: str
    client_name: Optional[str] = None
    location: Optional[str] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    budget_previsionnel: float = 0.0
    status: str = "planification"
    progress_percent: float = 0.0

class ProjectCreate(ProjectBase):
    pass

class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    client_name: Optional[str] = None
    location: Optional[str] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    budget_previsionnel: Optional[float] = None
    status: Optional[str] = None
    progress_percent: Optional[float] = None

class ProjectOut(ProjectBase):
    id: str
    tenant_id: str
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)

class TeamBase(BaseModel):
    company_name: str
    specialty: Optional[str] = None
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None
    contact_email: Optional[str] = None

class TeamCreate(TeamBase):
    pass

class TeamOut(TeamBase):
    id: str
    project_id: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class TeamMemberBase(BaseModel):
    name: str
    role: Optional[str] = None
    phone: Optional[str] = None

class TeamMemberCreate(TeamMemberBase):
    pass

class TeamMemberOut(TeamMemberBase):
    id: str
    team_id: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class IncidentBase(BaseModel):
    title: str
    description: Optional[str] = None
    severity: str
    location_detail: Optional[str] = None
    occurred_at: datetime
    injury_count: int = 0
    damage_estimate: float = 0.0

class IncidentCreate(IncidentBase):
    project_id: str

class IncidentUpdate(BaseModel):
    status: Optional[str] = None
    resolution_notes: Optional[str] = None

class IncidentOut(IncidentBase):
    id: str
    project_id: str
    status: str
    resolution_notes: Optional[str] = None
    resolved_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)

class PhotoOut(BaseModel):
    id: str
    project_id: str
    url: str
    caption: Optional[str] = None
    location_tag: Optional[str] = None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class BudgetLineBase(BaseModel):
    label: str
    category: str
    amount_previsionnel: float
    amount_reel: float = 0.0
    invoice_ref: Optional[str] = None

class BudgetLineCreate(BudgetLineBase):
    pass

class BudgetLineOut(BudgetLineBase):
    id: str
    project_id: str
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)

class TaskBase(BaseModel):
    title: str
    description: Optional[str] = None
    assigned_team: Optional[str] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    status: str = "a_faire"
    priority: str = "moyenne"
    progress_percent: float = 0.0

class TaskCreate(TaskBase):
    pass

class TaskUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    assigned_team: Optional[str] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    status: Optional[str] = None
    priority: Optional[str] = None
    progress_percent: Optional[float] = None

class TaskOut(TaskBase):
    id: str
    project_id: str
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)

class AuditLogOut(BaseModel):
    id: str
    tenant_id: str
    user_id: Optional[str] = None
    action: str
    resource_type: str
    resource_id: Optional[str] = None
    details: Optional[str] = None
    ip_address: Optional[str] = None
    created_at: datetime
    user_name: Optional[str] = None
    model_config = ConfigDict(from_attributes=True)

class NotificationOut(BaseModel):
    id: str
    user_id: str
    title: str
    message: Optional[str] = None
    type: str
    is_read: bool
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"

class LoginRequest(BaseModel):
    tenant_slug: str
    email: str
    password: str

class RegisterRequest(BaseModel):
    company_name: str
    company_slug: str
    first_name: str
    last_name: str
    email: str
    password: str
    phone: Optional[str] = None

# ═══════════════════════════════════════════════════════════════════════
# UTILITY FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════

def generate_id() -> str:
    import uuid
    return str(uuid.uuid4())

def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)

def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire, "type": "access"})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def create_refresh_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    to_encode.update({"exp": expire, "type": "refresh"})
    return jwt.encode(to_encode, REFRESH_SECRET, algorithm=ALGORITHM)

def decode_token(token: str, secret: str = SECRET_KEY) -> dict:
    try:
        payload = jwt.decode(token, secret, algorithms=[ALGORITHM])
        return payload
    except JWTError as e:
        logger.error("jwt_decode_error", error=str(e))
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
) -> User:
    token = credentials.credentials
    payload = decode_token(token)
    
    if payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")
    
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    
    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    
    return user

def require_role(allowed_roles: List[str]):
    def role_checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed_roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return user
    return role_checker

def log_audit(
    db: Session,
    tenant_id: str,
    user_id: Optional[str],
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    details: Optional[str] = None,
    ip_address: Optional[str] = None
):
    log = AuditLog(
        id=generate_id(),
        tenant_id=tenant_id,
        user_id=user_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details=details,
        ip_address=ip_address
    )
    db.add(log)
    db.commit()

async def create_notification(
    db: Session,
    user_id: str,
    title: str,
    message: str,
    notif_type: str = "info"
):
    notif = Notification(
        id=generate_id(),
        user_id=user_id,
        title=title,
        message=message,
        type=notif_type
    )
    db.add(notif)
    db.commit()
    
    # Send via WebSocket
    await ws_manager.send_to_user(user_id, {
        "event": "notification",
        "data": {
            "id": notif.id,
            "title": title,
            "message": message,
            "type": notif_type
        }
    })

# ═══════════════════════════════════════════════════════════════════════
# WEBSOCKET MANAGER
# ═══════════════════════════════════════════════════════════════════════

class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, List[WebSocket]] = {}
    
    async def connect(self, websocket: WebSocket, user_id: str):
        await websocket.accept()
        if user_id not in self.active_connections:
            self.active_connections[user_id] = []
        self.active_connections[user_id].append(websocket)
        logger.info("ws_connect", user_id=user_id, total=len(self.active_connections[user_id]))
    
    def disconnect(self, websocket: WebSocket, user_id: str):
        if user_id in self.active_connections:
            if websocket in self.active_connections[user_id]:
                self.active_connections[user_id].remove(websocket)
            if not self.active_connections[user_id]:
                del self.active_connections[user_id]
        logger.info("ws_disconnect", user_id=user_id)
    
    async def send_to_user(self, user_id: str, message: dict):
        if user_id in self.active_connections:
            for ws in self.active_connections[user_id]:
                try:
                    await ws.send_json(message)
                except Exception as e:
                    logger.error("ws_send_error", user_id=user_id, error=str(e))

ws_manager = ConnectionManager()

# ═══════════════════════════════════════════════════════════════════════
# FASTAPI APP
# ═══════════════════════════════════════════════════════════════════════

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    Base.metadata.create_all(bind=engine)
    logger.info("database_initialized")
    
    # Seed data if needed
    db = SessionLocal()
    try:
        if not db.query(Tenant).first():
            logger.info("seeding_database")
            seed_demo_data(db)
    finally:
        db.close()
    
    yield
    
    # Shutdown
    logger.info("shutting_down")

app = FastAPI(
    title="ConstructionSaaS API",
    version="2.0.0",
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ═══════════════════════════════════════════════════════════════════════
# SEED DATA
# ═══════════════════════════════════════════════════════════════════════

def seed_demo_data(db: Session):
    # Create demo tenant
    tenant = Tenant(
        id=generate_id(),
        name="BTP Démo SA",
        slug="btp-demo",
        plan="enterprise",
        max_users=50,
        max_projects=20
    )
    db.add(tenant)
    db.flush()
    
    # Create demo users
    users_data = [
        ("admin@btp-demo.fr", "Admin2024!", "Admin", "Principal", "admin"),
        ("chef@btp-demo.fr", "Chef2024!", "Chef", "Chantier", "chef"),
        ("securite@btp-demo.fr", "Securite2024!", "Agent", "Sécurité", "securite"),
        ("obs@btp-demo.fr", "Obs2024!", "Observateur", "Externe", "observateur"),
    ]
    
    users = []
    for email, pwd, fname, lname, role in users_data:
        user = User(
            id=generate_id(),
            tenant_id=tenant.id,
            email=email,
            password_hash=hash_password(pwd),
            first_name=fname,
            last_name=lname,
            role=role,
            phone="+33 6 12 34 56 78"
        )
        db.add(user)
        users.append(user)
    
    db.flush()
    
    # Create demo projects
    projects_data = [
        ("Résidence Les Pins", "Immobilière Durand", "15 Avenue des Champs, 75008 Paris", 2500000.0, 45.0, "en_cours"),
        ("Centre Commercial Ouest", "SCI Commercia", "Zone industrielle, 69000 Lyon", 8000000.0, 20.0, "en_cours"),
        ("Pont de la Liberté", "Ville de Marseille", "Port de Marseille, 13000", 15000000.0, 10.0, "planification"),
    ]
    
    projects = []
    for name, client, loc, budget, progress, st in projects_data:
        proj = Project(
            id=generate_id(),
            tenant_id=tenant.id,
            name=name,
            client_name=client,
            location=loc,
            start_date=datetime.now(timezone.utc) - timedelta(days=30),
            end_date=datetime.now(timezone.utc) + timedelta(days=180),
            budget_previsionnel=budget,
            status=st,
            progress_percent=progress
        )
        db.add(proj)
        projects.append(proj)
    
    db.flush()
    
    # Create incidents for first project
    incidents_data = [
        ("Chute d'outils depuis échafaudage", "grave", "ouvert", 1, 5000.0),
        ("Fuite d'huile hydraulique", "moyen", "en_cours", 0, 2000.0),
        ("Câble électrique exposé", "critique", "resolu", 0, 500.0),
        ("Glissade sur sol humide", "faible", "ferme", 0, 0.0),
    ]
    
    for title, sev, st, inj, dmg in incidents_data:
        inc = Incident(
            id=generate_id(),
            project_id=projects[0].id,
            title=title,
            description=f"Description détaillée: {title}",
            severity=sev,
            status=st,
            location_detail="Zone A - Étage 2",
            occurred_at=datetime.now(timezone.utc) - timedelta(days=5),
            injury_count=inj,
            damage_estimate=dmg,
            resolution_notes="Résolu avec succès" if st in ["resolu", "ferme"] else None,
            resolved_at=datetime.now(timezone.utc) - timedelta(days=1) if st in ["resolu", "ferme"] else None
        )
        db.add(inc)
    
    # Create budget lines for first project
    budget_data = [
        ("Béton armé - Fondations", "materiaux", 450000.0, 420000.0),
        ("Main d'œuvre maçonnerie", "main_oeuvre", 280000.0, 300000.0),
        ("Grue mobile location", "equipements", 85000.0, 85000.0),
        ("Sous-traitance plomberie", "sous_traitance", 120000.0, 110000.0),
        ("EPI et signalisation", "securite", 15000.0, 12000.0),
    ]
    
    for label, cat, prev, reel in budget_data:
        bl = BudgetLine(
            id=generate_id(),
            project_id=projects[0].id,
            label=label,
            category=cat,
            amount_previsionnel=prev,
            amount_reel=reel,
            invoice_ref=f"INV-{generate_id()[:8].upper()}"
        )
        db.add(bl)
    
    # Create tasks for first project
    tasks_data = [
        ("Excavation terrain", "Terrassement SA", "a_faire", "haute", 0.0),
        ("Coulage dalle béton", "BTP Construction", "en_cours", "haute", 60.0),
        ("Montage structure métallique", "Métal Pro", "en_cours", "moyenne", 30.0),
        ("Installation réseau électrique", "Elec Services", "termine", "moyenne", 100.0),
        ("Peinture façade", "Déco Plus", "en_retard", "faible", 20.0),
    ]
    
    for title, team, st, prio, prog in tasks_data:
        task = Task(
            id=generate_id(),
            project_id=projects[0].id,
            title=title,
            description=f"Tâche: {title}",
            assigned_team=team,
            start_date=datetime.now(timezone.utc) - timedelta(days=10),
            end_date=datetime.now(timezone.utc) + timedelta(days=20) if st != "en_retard" else datetime.now(timezone.utc) - timedelta(days=2),
            status=st,
            priority=prio,
            progress_percent=prog
        )
        db.add(task)
    
    # Create teams for first project
    teams_data = [
        ("Terrassement SA", "Terrassement", "Jean Dupont", "+33 6 11 22 33 44", "contact@terrassement-sa.fr"),
        ("BTP Construction", "Gros œuvre", "Marie Martin", "+33 6 55 66 77 88", "marie@btp-construction.fr"),
    ]
    
    for company, spec, contact, phone, email in teams_data:
        team = Team(
            id=generate_id(),
            project_id=projects[0].id,
            company_name=company,
            specialty=spec,
            contact_name=contact,
            contact_phone=phone,
            contact_email=email
        )
        db.add(team)
        db.flush()
        
        # Add team members
        for i in range(3):
            member = TeamMember(
                id=generate_id(),
                team_id=team.id,
                name=f"Ouvrier {i+1}",
                role="Ouvrier qualifié",
                phone=f"+33 6 {10+i:02d} {20+i:02d} {30+i:02d} {40+i:02d}"
            )
            db.add(member)
    
    db.commit()
    logger.info("demo_data_seeded")

# ═══════════════════════════════════════════════════════════════════════
# FRONTEND SERVING
# ═══════════════════════════════════════════════════════════════════════

@app.get("/", response_class=HTMLResponse, include_in_schema=False)
async def serve_index():
    index_path = FRONTEND_DIR / "index.html"
    if index_path.exists():
        return HTMLResponse(content=index_path.read_text(encoding="utf-8"))
    return HTMLResponse("<h1>Frontend not found. Please ensure index.html is in the same directory.</h1>", status_code=404)

@app.get("/styles.css", include_in_schema=False)
async def serve_css():
    css_path = FRONTEND_DIR / "styles.css"
    if css_path.exists():
        return Response(content=css_path.read_bytes(), media_type="text/css")
    return Response("/* styles.css not found */", media_type="text/css")

# ═══════════════════════════════════════════════════════════════════════
# AUTH ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/auth/register", response_model=Token)
async def register(req: RegisterRequest, db: Session = Depends(get_db)):
    """Register new tenant with first admin user"""
    
    # Check if slug already exists
    if db.query(Tenant).filter(Tenant.slug == req.company_slug).first():
        raise HTTPException(status_code=400, detail=f"Company slug '{req.company_slug}' already exists")
    
    # Check if email already exists for this tenant
    if db.query(User).join(Tenant).filter(Tenant.slug == req.company_slug, User.email == req.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    
    # Create tenant
    tenant_id = generate_id()
    tenant = Tenant(
        id=tenant_id,
        name=req.company_name,
        slug=req.company_slug,
        plan="starter",
        max_users=10,
        max_projects=5
    )
    db.add(tenant)
    db.flush()
    
    # Create admin user
    user_id = generate_id()
    user = User(
        id=user_id,
        tenant_id=tenant_id,
        email=req.email,
        password_hash=hash_password(req.password),
        first_name=req.first_name,
        last_name=req.last_name,
        role="admin",
        phone=req.phone,
        last_login=datetime.now(timezone.utc)
    )
    db.add(user)
    db.commit()
    
    log_audit(db, tenant_id, user_id, "CREATE", "tenant", tenant_id, f"Registered: {req.company_name}")
    log_audit(db, tenant_id, user_id, "CREATE", "user", user_id, f"First admin: {req.email}")
    
    # Generate tokens
    access_token = create_access_token({"sub": user_id, "tenant_id": tenant_id, "role": "admin"})
    refresh_token = create_refresh_token({"sub": user_id, "tenant_id": tenant_id})
    
    logger.info("user_registered", user_id=user_id, tenant_id=tenant_id, email=req.email)
    
    return Token(access_token=access_token, refresh_token=refresh_token)

@app.post("/api/auth/login", response_model=Token)
async def login(req: LoginRequest, db: Session = Depends(get_db)):
    """Login with tenant slug + email + password"""
    
    # Find tenant
    tenant = db.query(Tenant).filter(Tenant.slug == req.tenant_slug).first()
    if not tenant:
        raise HTTPException(status_code=404, detail=f"No company found with identifier '{req.tenant_slug}'")
    
    if not tenant.is_active:
        raise HTTPException(status_code=403, detail="Company account is inactive")
    
    # Find user
    user = db.query(User).filter(
        User.tenant_id == tenant.id,
        User.email == req.email
    ).first()
    
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    
    if not user.is_active:
        raise HTTPException(status_code=403, detail="User account is inactive")
    
    # Update last login
    user.last_login = datetime.now(timezone.utc)
    db.commit()
    
    # Generate tokens
    access_token = create_access_token({"sub": user.id, "tenant_id": tenant.id, "role": user.role})
    refresh_token = create_refresh_token({"sub": user.id, "tenant_id": tenant.id})
    
    log_audit(db, tenant.id, user.id, "LOGIN", "user", user.id)
    logger.info("user_login", user_id=user.id, tenant_id=tenant.id, email=user.email)
    
    return Token(access_token=access_token, refresh_token=refresh_token)

@app.post("/api/auth/refresh", response_model=Token)
async def refresh_token(credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)):
    """Refresh access token using refresh token"""
    
    token = credentials.credentials
    payload = decode_token(token, REFRESH_SECRET)
    
    if payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid token type")
    
    user_id = payload.get("sub")
    tenant_id = payload.get("tenant_id")
    
    if not user_id or not tenant_id:
        raise HTTPException(status_code=401, detail="Invalid token")
    
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    
    # Generate new tokens
    access_token = create_access_token({"sub": user.id, "tenant_id": tenant_id, "role": user.role})
    new_refresh_token = create_refresh_token({"sub": user.id, "tenant_id": tenant_id})
    
    logger.info("token_refreshed", user_id=user_id)
    
    return Token(access_token=access_token, refresh_token=new_refresh_token)

@app.get("/api/auth/me", response_model=UserOut)
async def get_me(user: User = Depends(get_current_user)):
    """Get current user info"""
    return user

# ═══════════════════════════════════════════════════════════════════════
# TENANT ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/tenants/me", response_model=TenantOut)
async def get_my_tenant(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Get current user's tenant"""
    tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    return tenant

# ═══════════════════════════════════════════════════════════════════════
# PROJECT ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/projects", response_model=List[ProjectOut])
async def list_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List all projects for tenant"""
    projects = db.query(Project).filter(Project.tenant_id == user.tenant_id).all()
    return projects

@app.post("/api/projects", response_model=ProjectOut, dependencies=[Depends(require_role(["admin", "chef"]))])
async def create_project(project: ProjectCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create new project"""
    
    # Check project limit
    tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
    project_count = db.query(Project).filter(Project.tenant_id == user.tenant_id).count()
    
    if project_count >= tenant.max_projects:
        raise HTTPException(status_code=403, detail=f"Project limit reached ({tenant.max_projects}). Upgrade your plan.")
    
    proj_id = generate_id()
    new_proj = Project(
        id=proj_id,
        tenant_id=user.tenant_id,
        **project.model_dump()
    )
    db.add(new_proj)
    db.commit()
    db.refresh(new_proj)
    
    log_audit(db, user.tenant_id, user.id, "CREATE", "project", proj_id, f"Created: {project.name}")
    logger.info("project_created", project_id=proj_id, name=project.name)
    
    return new_proj

@app.get("/api/projects/{project_id}", response_model=ProjectOut)
async def get_project(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Get project by ID"""
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.tenant_id == user.tenant_id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    return project

@app.put("/api/projects/{project_id}", response_model=ProjectOut, dependencies=[Depends(require_role(["admin", "chef"]))])
async def update_project(project_id: str, updates: ProjectUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Update project"""
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.tenant_id == user.tenant_id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    for key, value in updates.model_dump(exclude_unset=True).items():
        setattr(project, key, value)
    
    project.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(project)
    
    log_audit(db, user.tenant_id, user.id, "UPDATE", "project", project_id)
    logger.info("project_updated", project_id=project_id)
    
    return project

@app.delete("/api/projects/{project_id}", dependencies=[Depends(require_role(["admin"]))])
async def delete_project(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Delete project"""
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.tenant_id == user.tenant_id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    db.delete(project)
    db.commit()
    
    log_audit(db, user.tenant_id, user.id, "DELETE", "project", project_id, f"Deleted: {project.name}")
    logger.info("project_deleted", project_id=project_id)
    
    return {"message": "Project deleted"}

# ═══════════════════════════════════════════════════════════════════════
# TEAM ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/projects/{project_id}/teams", response_model=List[TeamOut])
async def list_teams(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List teams for project"""
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    teams = db.query(Team).filter(Team.project_id == project_id).all()
    return teams

@app.post("/api/projects/{project_id}/teams", response_model=TeamOut, dependencies=[Depends(require_role(["admin", "chef"]))])
async def create_team(project_id: str, team: TeamCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create team for project"""
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    team_id = generate_id()
    new_team = Team(id=team_id, project_id=project_id, **team.model_dump())
    db.add(new_team)
    db.commit()
    db.refresh(new_team)
    
    log_audit(db, user.tenant_id, user.id, "CREATE", "team", team_id)
    
    return new_team

@app.get("/api/teams/{team_id}/members", response_model=List[TeamMemberOut])
async def list_team_members(team_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List team members"""
    team = db.query(Team).join(Project).filter(Team.id == team_id, Project.tenant_id == user.tenant_id).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    
    members = db.query(TeamMember).filter(TeamMember.team_id == team_id).all()
    return members

@app.post("/api/teams/{team_id}/members", response_model=TeamMemberOut, dependencies=[Depends(require_role(["admin", "chef"]))])
async def create_team_member(team_id: str, member: TeamMemberCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Add team member"""
    team = db.query(Team).join(Project).filter(Team.id == team_id, Project.tenant_id == user.tenant_id).first()
    if not team:
        raise HTTPException(status_code=404, detail="Team not found")
    
    member_id = generate_id()
    new_member = TeamMember(id=member_id, team_id=team_id, **member.model_dump())
    db.add(new_member)
    db.commit()
    db.refresh(new_member)
    
    log_audit(db, user.tenant_id, user.id, "CREATE", "team_member", member_id)
    
    return new_member

# ═══════════════════════════════════════════════════════════════════════
# INCIDENT ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/incidents", response_model=List[IncidentOut])
async def list_incidents(
    project_id: Optional[str] = None,
    severity: Optional[str] = None,
    status_filter: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List incidents with filters"""
    query = db.query(Incident).join(Project).filter(Project.tenant_id == user.tenant_id)
    
    if project_id:
        query = query.filter(Incident.project_id == project_id)
    if severity:
        query = query.filter(Incident.severity == severity)
    if status_filter:
        query = query.filter(Incident.status == status_filter)
    
    incidents = query.order_by(Incident.occurred_at.desc()).all()
    return incidents

@app.post("/api/incidents", response_model=IncidentOut, dependencies=[Depends(require_role(["admin", "chef", "securite"]))])
async def create_incident(incident: IncidentCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Report new incident"""
    project = db.query(Project).filter(Project.id == incident.project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    inc_id = generate_id()
    new_inc = Incident(id=inc_id, **incident.model_dump())
    db.add(new_inc)
    db.commit()
    db.refresh(new_inc)
    
    log_audit(db, user.tenant_id, user.id, "CREATE", "incident", inc_id, f"Severity: {incident.severity}")
    
    # Notify admins if critical
    if incident.severity in ["grave", "critique"]:
        admins = db.query(User).filter(User.tenant_id == user.tenant_id, User.role.in_(["admin", "securite"])).all()
        for admin in admins:
            await create_notification(
                db, admin.id,
                f"⚠️ Incident {incident.severity}",
                f"{incident.title} sur {project.name}",
                "warning"
            )
    
    return new_inc

@app.put("/api/incidents/{incident_id}", response_model=IncidentOut, dependencies=[Depends(require_role(["admin", "chef", "securite"]))])
async def update_incident(incident_id: str, updates: IncidentUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Update incident"""
    incident = db.query(Incident).join(Project).filter(
        Incident.id == incident_id,
        Project.tenant_id == user.tenant_id
    ).first()
    
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    
    for key, value in updates.model_dump(exclude_unset=True).items():
        setattr(incident, key, value)
    
    if updates.status == "resolu" and not incident.resolved_at:
        incident.resolved_at = datetime.now(timezone.utc)
    
    incident.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(incident)
    
    log_audit(db, user.tenant_id, user.id, "UPDATE", "incident", incident_id)
    
    return incident

@app.get("/api/projects/{project_id}/safety-score")
async def get_safety_score(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Calculate project safety score"""
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    cutoff = datetime.now(timezone.utc) - timedelta(days=90)
    incidents = db.query(Incident).filter(
        Incident.project_id == project_id,
        Incident.occurred_at >= cutoff
    ).all()
    
    if not incidents:
        return {"score": 100, "incidents_count": 0, "period_days": 90}
    
    # Calculate score
    severity_weights = {"faible": 5, "moyen": 15, "grave": 30, "critique": 50}
    penalty = sum(severity_weights.get(inc.severity, 10) for inc in incidents)
    score = max(0, 100 - penalty)
    
    return {
        "score": score,
        "incidents_count": len(incidents),
        "period_days": 90,
        "by_severity": {
            "faible": len([i for i in incidents if i.severity == "faible"]),
            "moyen": len([i for i in incidents if i.severity == "moyen"]),
            "grave": len([i for i in incidents if i.severity == "grave"]),
            "critique": len([i for i in incidents if i.severity == "critique"]),
        }
    }

# ═══════════════════════════════════════════════════════════════════════
# PHOTO ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.post("/api/projects/{project_id}/photos", response_model=PhotoOut, dependencies=[Depends(require_role(["admin", "chef"]))])
async def upload_photo(
    project_id: str,
    file: UploadFile = File(...),
    caption: str = "",
    location_tag: str = "",
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Upload photo"""
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    if not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    
    if file.size > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")
    
    # Save file
    photo_id = generate_id()
    ext = file.filename.split(".")[-1] if "." in file.filename else "jpg"
    filename = f"{photo_id}.{ext}"
    filepath = UPLOAD_DIR / filename
    
    with filepath.open("wb") as f:
        f.write(await file.read())
    
    # Create photo record
    photo = Photo(
        id=photo_id,
        project_id=project_id,
        url=f"/api/uploads/{filename}",
        caption=caption or None,
        location_tag=location_tag or None
    )
    db.add(photo)
    db.commit()
    db.refresh(photo)
    
    log_audit(db, user.tenant_id, user.id, "CREATE", "photo", photo_id)
    
    return photo

@app.get("/api/projects/{project_id}/photos", response_model=List[PhotoOut])
async def list_photos(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List photos for project"""
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    photos = db.query(Photo).filter(Photo.project_id == project_id).order_by(Photo.created_at.desc()).all()
    return photos

@app.get("/api/uploads/{filename}")
async def serve_upload(filename: str):
    """Serve uploaded file"""
    filepath = UPLOAD_DIR / filename
    if not filepath.exists():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(filepath)

# ═══════════════════════════════════════════════════════════════════════
# BUDGET ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/projects/{project_id}/budget", response_model=List[BudgetLineOut])
async def list_budget(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List budget lines"""
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    lines = db.query(BudgetLine).filter(BudgetLine.project_id == project_id).all()
    return lines

@app.post("/api/projects/{project_id}/budget", response_model=BudgetLineOut, dependencies=[Depends(require_role(["admin", "chef"]))])
async def create_budget_line(project_id: str, line: BudgetLineCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create budget line"""
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    line_id = generate_id()
    new_line = BudgetLine(id=line_id, project_id=project_id, **line.model_dump())
    db.add(new_line)
    db.commit()
    db.refresh(new_line)
    
    log_audit(db, user.tenant_id, user.id, "CREATE", "budget_line", line_id)
    
    return new_line

# ═══════════════════════════════════════════════════════════════════════
# TASK ENDPOINTS
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/projects/{project_id}/tasks", response_model=List[TaskOut])
async def list_tasks(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List tasks"""
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    tasks = db.query(Task).filter(Task.project_id == project_id).all()
    return tasks

@app.post("/api/projects/{project_id}/tasks", response_model=TaskOut, dependencies=[Depends(require_role(["admin", "chef"]))])
async def create_task(project_id: str, task: TaskCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create task"""
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    task_id = generate_id()
    new_task = Task(id=task_id, project_id=project_id, **task.model_dump())
    db.add(new_task)
    db.commit()
    db.refresh(new_task)
    
    log_audit(db, user.tenant_id, user.id, "CREATE", "task", task_id)
    
    return new_task

@app.put("/api/tasks/{task_id}", response_model=TaskOut, dependencies=[Depends(require_role(["admin", "chef"]))])
async def update_task(task_id: str, updates: TaskUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Update task"""
    task = db.query(Task).join(Project).filter(
        Task.id == task_id,
        Project.tenant_id == user.tenant_id
    ).first()
    
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    
    for key, value in updates.model_dump(exclude_unset=True).items():
        setattr(task, key, value)
    
    task.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(task)
    
    log_audit(db, user.tenant_id, user.id, "UPDATE", "task", task_id)
    
    return task

# ═══════════════════════════════════════════════════════════════════════
# USER MANAGEMENT
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/users", response_model=List[UserOut], dependencies=[Depends(require_role(["admin"]))])
async def list_users(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List all users in tenant"""
    users = db.query(User).filter(User.tenant_id == user.tenant_id).all()
    return users

@app.post("/api/users", response_model=UserOut, dependencies=[Depends(require_role(["admin"]))])
async def create_user(new_user: UserCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Create new user"""
    
    # Check user limit
    tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
    user_count = db.query(User).filter(User.tenant_id == user.tenant_id).count()
    
    if user_count >= tenant.max_users:
        raise HTTPException(status_code=403, detail=f"User limit reached ({tenant.max_users}). Upgrade your plan.")
    
    # Check if email exists
    if db.query(User).filter(User.tenant_id == user.tenant_id, User.email == new_user.email).first():
        raise HTTPException(status_code=400, detail="Email already exists")
    
    user_id = generate_id()
    created_user = User(
        id=user_id,
        tenant_id=user.tenant_id,
        email=new_user.email,
        password_hash=hash_password(new_user.password),
        first_name=new_user.first_name,
        last_name=new_user.last_name,
        role=new_user.role,
        phone=new_user.phone
    )
    db.add(created_user)
    db.commit()
    db.refresh(created_user)
    
    log_audit(db, user.tenant_id, user.id, "CREATE", "user", user_id, f"Created: {new_user.email}")
    
    return created_user

# ═══════════════════════════════════════════════════════════════════════
# DASHBOARD
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/dashboard/summary")
async def dashboard_summary(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Get dashboard summary"""
    
    # Projects
    projects = db.query(Project).filter(Project.tenant_id == user.tenant_id).all()
    active_projects = [p for p in projects if p.status in ["en_cours", "planification"]]
    
    # Budget
    total_budget_prev = sum(p.budget_previsionnel for p in projects)
    
    # Budget lines
    budget_lines = db.query(BudgetLine).join(Project).filter(Project.tenant_id == user.tenant_id).all()
    total_budget_reel = sum(bl.amount_reel for bl in budget_lines)
    
    # Incidents
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    open_incidents = db.query(Incident).join(Project).filter(
        Project.tenant_id == user.tenant_id,
        Incident.status.in_(["ouvert", "en_cours"])
    ).count()
    
    # Tasks
    tasks = db.query(Task).join(Project).filter(Project.tenant_id == user.tenant_id).all()
    overdue_tasks = len([t for t in tasks if t.end_date and t.end_date < datetime.now(timezone.utc) and t.status != "termine"])
    
    # Average progress
    avg_progress = sum(p.progress_percent for p in projects) / len(projects) if projects else 0
    
    # Safety score (average across projects)
    scores = []
    for proj in projects:
        proj_incidents = db.query(Incident).filter(
            Incident.project_id == proj.id,
            Incident.occurred_at >= cutoff
        ).all()
        
        severity_weights = {"faible": 5, "moyen": 15, "grave": 30, "critique": 50}
        penalty = sum(severity_weights.get(inc.severity, 10) for inc in proj_incidents)
        score = max(0, 100 - penalty)
        scores.append(score)
    
    avg_safety_score = sum(scores) / len(scores) if scores else 100
    
    return {
        "active_projects": len(active_projects),
        "total_budget_previsionnel": total_budget_prev,
        "total_budget_reel": total_budget_reel,
        "open_incidents": open_incidents,
        "avg_progress": round(avg_progress, 1),
        "avg_safety_score": round(avg_safety_score, 0),
        "overdue_tasks": overdue_tasks,
        "projects": [
            {
                "id": p.id,
                "name": p.name,
                "status": p.status,
                "progress_percent": p.progress_percent,
                "budget_previsionnel": p.budget_previsionnel
            }
            for p in projects
        ]
    }

# ═══════════════════════════════════════════════════════════════════════
# AUDIT LOG
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/audit-logs", dependencies=[Depends(require_role(["admin"]))])
async def list_audit_logs(
    limit: int = 100,
    resource_type: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List audit logs"""
    query = db.query(AuditLog, User.first_name, User.last_name).outerjoin(User).filter(
        AuditLog.tenant_id == user.tenant_id
    )
    
    if resource_type:
        query = query.filter(AuditLog.resource_type == resource_type)
    
    results = query.order_by(AuditLog.created_at.desc()).limit(limit).all()
    
    logs = []
    for log, fname, lname in results:
        log_dict = AuditLogOut.model_validate(log).model_dump()
        log_dict["user_name"] = f"{fname} {lname}" if fname and lname else None
        logs.append(log_dict)
    
    return logs

# ═══════════════════════════════════════════════════════════════════════
# NOTIFICATIONS
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/notifications", response_model=List[NotificationOut])
async def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """List user notifications"""
    notifs = db.query(Notification).filter(
        Notification.user_id == user.id
    ).order_by(Notification.created_at.desc()).limit(50).all()
    return notifs

@app.put("/api/notifications/{notif_id}/read")
async def mark_notification_read(notif_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Mark notification as read"""
    notif = db.query(Notification).filter(
        Notification.id == notif_id,
        Notification.user_id == user.id
    ).first()
    
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    
    notif.is_read = True
    db.commit()
    
    return {"message": "Marked as read"}

@app.put("/api/notifications/read-all")
async def mark_all_read(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Mark all notifications as read"""
    db.query(Notification).filter(
        Notification.user_id == user.id,
        Notification.is_read == False
    ).update({"is_read": True})
    db.commit()
    
    return {"message": "All marked as read"}

# ═══════════════════════════════════════════════════════════════════════
# PDF EXPORT
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/projects/{project_id}/report/pdf", dependencies=[Depends(require_role(["admin", "chef"]))])
async def export_project_pdf(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Export project report as PDF"""
    
    project = db.query(Project).filter(Project.id == project_id, Project.tenant_id == user.tenant_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Get data
    budget_lines = db.query(BudgetLine).filter(BudgetLine.project_id == project_id).all()
    incidents = db.query(Incident).filter(Incident.project_id == project_id).order_by(Incident.occurred_at.desc()).limit(20).all()
    tasks = db.query(Task).filter(Task.project_id == project_id).all()
    
    # Calculate safety score
    cutoff = datetime.now(timezone.utc) - timedelta(days=90)
    recent_incidents = [i for i in incidents if i.occurred_at >= cutoff]
    severity_weights = {"faible": 5, "moyen": 15, "grave": 30, "critique": 50}
    penalty = sum(severity_weights.get(inc.severity, 10) for inc in recent_incidents)
    safety_score = max(0, 100 - penalty)
    
    # Create PDF
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=2*cm, leftMargin=2*cm, topMargin=2*cm, bottomMargin=2*cm)
    
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle('CustomTitle', parent=styles['Heading1'], fontSize=18, textColor=colors.HexColor("#1e3a5f"), spaceAfter=12)
    heading_style = ParagraphStyle('CustomHeading', parent=styles['Heading2'], fontSize=14, textColor=colors.HexColor("#2563eb"), spaceAfter=10, spaceBefore=12)
    
    story = []
    
    # Title
    story.append(Paragraph(f"Rapport de Projet: {project.name}", title_style))
    story.append(Spacer(1, 0.3*cm))
    
    # General info
    info_data = [
        ["Client", project.client_name or "—"],
        ["Localisation", project.location or "—"],
        ["Statut", project.status],
        ["Avancement", f"{project.progress_percent}%"],
        ["Score Sécurité", f"{safety_score}/100"],
    ]
    
    info_table = Table(info_data, colWidths=[5*cm, 12*cm])
    info_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (0, -1), colors.HexColor("#f0f4f8")),
        ('TEXTCOLOR', (0, 0), (-1, -1), colors.black),
        ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
        ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, -1), 10),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    
    story.append(info_table)
    story.append(Spacer(1, 0.5*cm))
    
    # Budget section
    story.append(Paragraph("Synthèse Budgétaire", heading_style))
    
    budget_by_cat = {}
    for line in budget_lines:
        if line.category not in budget_by_cat:
            budget_by_cat[line.category] = {"prev": 0, "reel": 0}
        budget_by_cat[line.category]["prev"] += line.amount_previsionnel
        budget_by_cat[line.category]["reel"] += line.amount_reel
    
    budget_data = [["Catégorie", "Prévisionnel", "Réel", "Écart"]]
    total_prev = 0
    total_reel = 0
    
    for cat, amounts in budget_by_cat.items():
        prev = amounts["prev"]
        reel = amounts["reel"]
        ecart = reel - prev
        total_prev += prev
        total_reel += reel
        
        budget_data.append([
            cat.replace("_", " ").title(),
            f"{prev:,.0f} €",
            f"{reel:,.0f} €",
            f"{ecart:+,.0f} €"
        ])
    
    total_ecart = total_reel - total_prev
    budget_data.append([
        "TOTAL",
        f"{total_prev:,.0f} €",
        f"{total_reel:,.0f} €",
        f"{total_ecart:+,.0f} €"
    ])
    
    budget_table = Table(budget_data, colWidths=[6*cm, 4*cm, 4*cm, 3*cm])
    budget_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor("#2563eb")),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, -1), 9),
        ('BACKGROUND', (0, -1), (-1, -1), colors.HexColor("#f0f4f8")),
        ('FONTNAME', (0, -1), (-1, -1), 'Helvetica-Bold'),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
    ]))
    
    story.append(budget_table)
    story.append(Spacer(1, 0.5*cm))
    
    # Incidents section
    story.append(Paragraph(f"Incidents de Sécurité ({len(incidents)} total, {len(recent_incidents)} 90 derniers jours)", heading_style))
    
    if incidents:
        inc_data = [["Date", "Titre", "Gravité", "Statut", "Blessés"]]
        
        for inc in incidents[:20]:
            inc_data.append([
                inc.occurred_at.strftime("%d/%m/%Y"),
                inc.title[:40],
                inc.severity.title(),
                inc.status.replace("_", " ").title(),
                str(inc.injury_count) if inc.injury_count > 0 else "—"
            ])
        
        inc_table = Table(inc_data, colWidths=[2.5*cm, 7*cm, 3*cm, 3*cm, 1.5*cm])
        inc_table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor("#ef4444")),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
            ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, -1), 8),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
        ]))
        
        story.append(inc_table)
    else:
        story.append(Paragraph("Aucun incident signalé.", styles['Normal']))
    
    story.append(Spacer(1, 0.5*cm))
    
    # Tasks section
    story.append(Paragraph("Tâches", heading_style))
    
    tasks_by_status = {"a_faire": 0, "en_cours": 0, "termine": 0, "en_retard": 0}
    for task in tasks:
        status = task.status
        if status == "a_faire" and task.end_date and task.end_date < datetime.now(timezone.utc):
            status = "en_retard"
        tasks_by_status[status] = tasks_by_status.get(status, 0) + 1
    
    task_summary = [
        ["Statut", "Nombre"],
        ["À faire", str(tasks_by_status.get("a_faire", 0))],
        ["En cours", str(tasks_by_status.get("en_cours", 0))],
        ["Terminé", str(tasks_by_status.get("termine", 0))],
        ["En retard", str(tasks_by_status.get("en_retard", 0))],
    ]
    
    task_table = Table(task_summary, colWidths=[8*cm, 4*cm])
    task_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor("#3b82f6")),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, -1), 10),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
    ]))
    
    story.append(task_table)
    
    # Footer
    story.append(Spacer(1, 1*cm))
    footer_style = ParagraphStyle('Footer', parent=styles['Normal'], fontSize=8, textColor=colors.grey)
    story.append(Paragraph(f"Rapport généré le {datetime.now().strftime('%d/%m/%Y à %H:%M')} par ConstructionSaaS", footer_style))
    
    # Build PDF
    doc.build(story)
    buffer.seek(0)
    
    log_audit(db, user.tenant_id, user.id, "EXPORT", "project_pdf", project_id)
    
    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=rapport_{project.name.replace(' ', '_')}.pdf"}
    )

# ═══════════════════════════════════════════════════════════════════════
# WEBSOCKET
# ═══════════════════════════════════════════════════════════════════════

@app.websocket("/ws/{tenant_id}/{user_id}")
async def websocket_endpoint(websocket: WebSocket, tenant_id: str, user_id: str, token: str):
    """WebSocket connection for real-time notifications"""
    
    try:
        # Verify token
        payload = decode_token(token)
        if payload.get("sub") != user_id or payload.get("tenant_id") != tenant_id:
            await websocket.close(code=1008, reason="Invalid token")
            return
        
        await ws_manager.connect(websocket, user_id)
        
        try:
            while True:
                data = await websocket.receive_text()
                if data == "ping":
                    await websocket.send_json({"event": "pong"})
        except WebSocketDisconnect:
            ws_manager.disconnect(websocket, user_id)
    
    except Exception as e:
        logger.error("websocket_error", error=str(e))
        try:
            await websocket.close(code=1011, reason="Internal error")
        except:
            pass

# ═══════════════════════════════════════════════════════════════════════
# AI FEATURES
# ═══════════════════════════════════════════════════════════════════════

class ChatRequest(BaseModel):
    message: str
    project_id: Optional[str] = None
    context: Optional[dict] = None

class ChatResponse(BaseModel):
    reply: str
    action: Optional[str] = None

@app.post("/api/ai/chat", response_model=ChatResponse)
async def ai_chat(request: ChatRequest, user: User = Depends(get_current_user)):
    """AI Assistant Chat Endpoint"""
    
    msg = request.message.lower()
    reply = "Je suis votre assistant Dialg'IA. Comment puis-je vous aider ?"
    
    if "projet" in msg or "budget" in msg:
        reply = "Je peux analyser l'état d'avancement du projet ou les écarts budgétaires. Souhaitez-vous un rapport de synthèse ?"
    elif "incident" in msg or "sécurité" in msg:
        reply = "La sécurité est primordiale. Avez-vous besoin d'analyser une photo d'incident ou de générer un rapport QSE ?"
    elif "retard" in msg or "planning" in msg:
        reply = "D'après les dernières données, je peux effectuer une analyse prédictive des retards critiques. Voulez-vous lancer l'analyse prédictive ?"
    elif "bonjour" in msg or "salut" in msg:
        reply = f"Bonjour {user.first_name if user.first_name else ''} ! Que puis-je faire pour vous aujourd'hui ?"
        
    return {"reply": reply, "action": "none"}

class PredictionRequest(BaseModel):
    project_id: str

class PredictionResponse(BaseModel):
    risk_level: str
    confidence: int
    estimated_delay_days: int
    critical_factors: List[str]
    recommendations: List[str]

@app.post("/api/ai/predict", response_model=PredictionResponse)
async def ai_predict_delays(request: PredictionRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """AI Endpoint: Predict potential project delays based on historical data & tasks"""
    
    project = db.query(Project).filter(
        Project.id == request.project_id,
        Project.tenant_id == user.tenant_id
    ).first()
    
    if not project:
        raise HTTPException(status_code=404, detail="Projet non trouvé")
        
    # Mocking AI Prediction Engine output
    # In a real app we'd send tasks & budget data to OpenAI/Anthropic
    risk = "Élevé" if project.status == "retard" else ("Moyen" if project.status == "en_cours" else "Faible")
    delay = 14 if risk == "Élevé" else 3
    
    return {
        "risk_level": risk,
        "confidence": 85,
        "estimated_delay_days": delay,
        "critical_factors": [
            "Retard d'approvisionnement matériel Gros Oeuvre",
            "Météo défavorable prévue"
        ],
        "recommendations": [
            "Accélérer les commandes de matériaux",
            "Acheter des bâches de protection supplémentaires"
        ]
    }

class ImageAnalysisRequest(BaseModel):
    image_data: str # Base64 encoded image
    project_id: Optional[str] = None
    context: Optional[str] = None

class ImageAnalysisResponse(BaseModel):
    anomalies_detected: bool
    risk_score: int
    findings: List[str]
    suggested_actions: List[str]

@app.post("/api/ai/analyze-photo", response_model=ImageAnalysisResponse)
async def ai_analyze_photo(request: ImageAnalysisRequest, user: User = Depends(get_current_user)):
    """AI Endpoint: Analyze construction site photos for safety anomalies or defects"""
    
    # Mocking Vision AI output
    # In a real app we'd decode the base64 and send it to OpenAI Vision API
    import random
    
    anomalies = random.choice([True, False, False]) # 33% chance of finding an issue
    
    if anomalies:
        return {
            "anomalies_detected": True,
            "risk_score": 75,
            "findings": [
                "Absence de garde-corps sur la structure principale",
                "Ouvrier détecté sans casque de sécurité (EPI manquant)"
            ],
            "suggested_actions": [
                "Interrompre les travaux dans la zone signalée",
                "Rappeler les consignes du port des EPI",
                "Générer une fiche de non-conformité"
            ]
        }
    else:
        return {
            "anomalies_detected": False,
            "risk_score": 10,
            "findings": ["Aucune anomalie critique détectée visuellement. Les EPI semblent respectés."],
            "suggested_actions": ["Poursuivre les travaux normalement"]
        }

# ═══════════════════════════════════════════════════════════════════════
# HEALTH CHECK
# ═══════════════════════════════════════════════════════════════════════

@app.get("/api/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "ok", "version": "2.0.0", "timestamp": datetime.now(timezone.utc).isoformat()}

# ═══════════════════════════════════════════════════════════════════════
# ERROR HANDLER
# ═══════════════════════════════════════════════════════════════════════

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("unhandled_exception", error=str(exc), path=request.url.path)
    return Response(
        content=json.dumps({"detail": "Internal server error"}),
        status_code=500,
        media_type="application/json"
    )

# ═══════════════════════════════════════════════════════════════════════
# RUN SERVER
# ═══════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    import uvicorn
    print("""
    ╔═══════════════════════════════════════════════════════════════════╗
    ║         🏗  ConstructionSaaS Backend v2.0 - FastAPI API          ║
    ╠═══════════════════════════════════════════════════════════════════╣
    ║  Server starting on: http://localhost:8000                        ║
    ║  API Documentation:  http://localhost:8000/docs                   ║
    ║  Frontend Interface: http://localhost:8000                        ║
    ╠═══════════════════════════════════════════════════════════════════╣
    ║  Demo credentials (tenant: btp-demo):                             ║
    ║  • admin@btp-demo.fr / Admin2024! (Administrateur)                ║
    ║  • chef@btp-demo.fr / Chef2024! (Chef de chantier)                ║
    ║  • securite@btp-demo.fr / Securite2024! (Sécurité)                ║
    ║  • obs@btp-demo.fr / Obs2024! (Observateur)                       ║
    ╚═══════════════════════════════════════════════════════════════════╝
    """)
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="info")