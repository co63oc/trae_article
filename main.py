from fastapi import FastAPI, Depends, HTTPException, status, Form, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, Boolean, ForeignKey
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session, relationship
from pydantic import BaseModel, EmailStr
from passlib.context import CryptContext
from jose import JWTError, jwt
from datetime import datetime, timedelta, timezone
from typing import Optional, List
import os

def local_now():
    return datetime.now(timezone.utc).astimezone()

def dt_to_iso(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()

DATABASE_URL = "sqlite:///./app.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

SECRET_KEY = "your-secret-key-change-in-production"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 1440

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True, nullable=False)
    email = Column(String(100), unique=True, index=True, nullable=False)
    password = Column(String(255), nullable=False)
    is_admin = Column(Boolean, default=False)
    created_at = Column(DateTime, default=local_now)
    articles = relationship("Article", back_populates="author")

class Article(Base):
    __tablename__ = "articles"
    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    content = Column(Text, nullable=False)
    author_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=local_now)
    updated_at = Column(DateTime, default=local_now, onupdate=local_now)
    author = relationship("User", back_populates="articles")

Base.metadata.create_all(bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def verify_password(plain_password, hashed_password):
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password):
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def get_user_by_username(db: Session, username: str):
    return db.query(User).filter(User.username == username).first()

def get_user_by_email(db: Session, email: str):
    return db.query(User).filter(User.email == email).first()

def create_user(db: Session, username: str, email: str, password: str, is_admin: bool = False):
    hashed_password = get_password_hash(password)
    db_user = User(username=username, email=email, password=hashed_password, is_admin=is_admin)
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

app = FastAPI(title="文章管理系统")

app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

def get_current_user_from_token(token: str, db: Session):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            return None
    except JWTError:
        return None
    user = get_user_by_username(db, username)
    return user

class UserCreate(BaseModel):
    username: str
    email: EmailStr
    password: str

class UserLogin(BaseModel):
    username: str
    password: str

class ArticleCreate(BaseModel):
    title: str
    content: str

class ArticleUpdate(BaseModel):
    title: str
    content: str

@app.get("/", response_class=HTMLResponse)
async def root(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})

@app.get("/register", response_class=HTMLResponse)
async def register_page(request: Request):
    return templates.TemplateResponse("register.html", {"request": request})

@app.get("/login", response_class=HTMLResponse)
async def login_page(request: Request):
    return templates.TemplateResponse("login.html", {"request": request})

@app.get("/articles", response_class=HTMLResponse)
async def articles_page(request: Request):
    return templates.TemplateResponse("articles.html", {"request": request})

@app.get("/article/{article_id}", response_class=HTMLResponse)
async def article_detail_page(request: Request, article_id: int):
    return templates.TemplateResponse("article_detail.html", {"request": request, "article_id": article_id})

@app.get("/article/edit/{article_id}", response_class=HTMLResponse)
async def article_edit_page(request: Request, article_id: int):
    return templates.TemplateResponse("article_edit.html", {"request": request, "article_id": article_id})

@app.get("/admin", response_class=HTMLResponse)
async def admin_page(request: Request):
    return templates.TemplateResponse("admin.html", {"request": request})

@app.post("/api/register")
async def register(user: UserCreate, db: Session = Depends(get_db)):
    db_user = get_user_by_username(db, user.username)
    if db_user:
        raise HTTPException(status_code=400, detail="用户名已存在")
    db_user = get_user_by_email(db, user.email)
    if db_user:
        raise HTTPException(status_code=400, detail="邮箱已存在")
    is_first_user = db.query(User).count() == 0
    user = create_user(db, user.username, user.email, user.password, is_admin=is_first_user)
    return {"message": "注册成功", "is_admin": user.is_admin}

@app.post("/api/login")
async def login(user: UserLogin, db: Session = Depends(get_db)):
    db_user = get_user_by_username(db, user.username)
    if not db_user or not verify_password(user.password, db_user.password):
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": db_user.username, "is_admin": db_user.is_admin, "user_id": db_user.id},
        expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer", "username": db_user.username, "is_admin": db_user.is_admin}

@app.get("/api/me")
async def read_users_me(request: Request, db: Session = Depends(get_db)):
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        raise HTTPException(status_code=401, detail="未授权")
    token = auth_header.replace("Bearer ", "")
    user = get_current_user_from_token(token, db)
    if not user:
        raise HTTPException(status_code=401, detail="未授权")
    return {"id": user.id, "username": user.username, "email": user.email, "is_admin": user.is_admin}

@app.get("/api/users")
async def get_users(request: Request, db: Session = Depends(get_db)):
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        raise HTTPException(status_code=401, detail="未授权")
    token = auth_header.replace("Bearer ", "")
    user = get_current_user_from_token(token, db)
    if not user or not user.is_admin:
        raise HTTPException(status_code=403, detail="权限不足")
    users = db.query(User).all()
    return [{"id": u.id, "username": u.username, "email": u.email, "is_admin": u.is_admin, "created_at": dt_to_iso(u.created_at)} for u in users]

@app.post("/api/articles")
async def create_article(article: ArticleCreate, request: Request, db: Session = Depends(get_db)):
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        raise HTTPException(status_code=401, detail="未授权")
    token = auth_header.replace("Bearer ", "")
    user = get_current_user_from_token(token, db)
    if not user:
        raise HTTPException(status_code=401, detail="未授权")
    db_article = Article(title=article.title, content=article.content, author_id=user.id)
    db.add(db_article)
    db.commit()
    db.refresh(db_article)
    return {"id": db_article.id, "title": db_article.title, "content": db_article.content}

@app.get("/api/articles")
async def get_articles(request: Request, db: Session = Depends(get_db)):
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        raise HTTPException(status_code=401, detail="未授权")
    token = auth_header.replace("Bearer ", "")
    user = get_current_user_from_token(token, db)
    if not user:
        raise HTTPException(status_code=401, detail="未授权")
    articles = db.query(Article).filter(Article.author_id == user.id).order_by(Article.created_at.desc()).all()
    result = []
    for a in articles:
        result.append({
            "id": a.id,
            "title": a.title,
            "content": a.content,
            "created_at": dt_to_iso(a.created_at),
            "updated_at": dt_to_iso(a.updated_at)
        })
    return result

@app.get("/api/articles/{article_id}")
async def get_article(article_id: int, db: Session = Depends(get_db)):
    article = db.query(Article).filter(Article.id == article_id).first()
    if not article:
        raise HTTPException(status_code=404, detail="文章不存在")
    return {
        "id": article.id,
        "title": article.title,
        "content": article.content,
        "author_id": article.author_id,
        "author_name": article.author.username if article.author else None,
        "created_at": dt_to_iso(article.created_at),
        "updated_at": dt_to_iso(article.updated_at)
    }

@app.put("/api/articles/{article_id}")
async def update_article(article_id: int, article: ArticleUpdate, request: Request, db: Session = Depends(get_db)):
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        raise HTTPException(status_code=401, detail="未授权")
    token = auth_header.replace("Bearer ", "")
    user = get_current_user_from_token(token, db)
    if not user:
        raise HTTPException(status_code=401, detail="未授权")
    db_article = db.query(Article).filter(Article.id == article_id).first()
    if not db_article:
        raise HTTPException(status_code=404, detail="文章不存在")
    if db_article.author_id != user.id:
        raise HTTPException(status_code=403, detail="无权编辑此文章")
    db_article.title = article.title
    db_article.content = article.content
    db.commit()
    db.refresh(db_article)
    return {"id": db_article.id, "title": db_article.title, "content": db_article.content}

@app.delete("/api/articles/{article_id}")
async def delete_article(article_id: int, request: Request, db: Session = Depends(get_db)):
    auth_header = request.headers.get("Authorization")
    if not auth_header:
        raise HTTPException(status_code=401, detail="未授权")
    token = auth_header.replace("Bearer ", "")
    user = get_current_user_from_token(token, db)
    if not user:
        raise HTTPException(status_code=401, detail="未授权")
    db_article = db.query(Article).filter(Article.id == article_id).first()
    if not db_article:
        raise HTTPException(status_code=404, detail="文章不存在")
    if db_article.author_id != user.id:
        raise HTTPException(status_code=403, detail="无权删除此文章")
    db.delete(db_article)
    db.commit()
    return {"message": "删除成功"}
