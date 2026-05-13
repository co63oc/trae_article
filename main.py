from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from typing import List
from database import engine, get_db, Base
from models import User, Article
from schemas import (
    UserCreate, UserLogin, UserResponse, UserList, Token,
    ArticleCreate, ArticleUpdate, ArticleResponse, ArticleList
)
from auth import (
    get_password_hash, verify_password, create_access_token,
    get_current_user, get_current_admin
)
from datetime import datetime, timezone
import os

Base.metadata.create_all(bind=engine)

app = FastAPI(title="文章管理系统", description="注册登录 + Markdown文章管理")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

static_dir = os.path.join(os.path.dirname(__file__), "static")
if not os.path.exists(static_dir):
    os.makedirs(static_dir)
app.mount("/static", StaticFiles(directory=static_dir), name="static")


def create_admin_user(db: Session):
    admin = db.query(User).filter(User.username == "admin").first()
    if not admin:
        admin = User(
            username="admin",
            email="admin@example.com",
            password_hash=get_password_hash("admin123"),
            is_admin=True
        )
        db.add(admin)
        db.commit()


@app.on_event("startup")
async def startup_event():
    db = next(get_db())
    create_admin_user(db)
    db.close()


@app.get("/")
async def root():
    return FileResponse(os.path.join(static_dir, "index.html"))


@app.get("/register")
async def register_page():
    return FileResponse(os.path.join(static_dir, "register.html"))


@app.get("/login")
async def login_page():
    return FileResponse(os.path.join(static_dir, "login.html"))


@app.get("/admin")
async def admin_page():
    return FileResponse(os.path.join(static_dir, "admin.html"))


@app.get("/articles")
async def articles_page():
    return FileResponse(os.path.join(static_dir, "articles.html"))


@app.get("/article/create")
async def create_article_page():
    return FileResponse(os.path.join(static_dir, "create_article.html"))


@app.get("/article/edit/{article_id}")
async def edit_article_page(article_id: int):
    return FileResponse(os.path.join(static_dir, "edit_article.html"))


@app.get("/article/view/{article_id}")
async def view_article_page(article_id: int):
    return FileResponse(os.path.join(static_dir, "view_article.html"))


@app.post("/api/register", response_model=Token)
async def register(user_data: UserCreate, db: Session = Depends(get_db)):
    existing_user = db.query(User).filter(
        (User.username == user_data.username) | (User.email == user_data.email)
    ).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="用户名或邮箱已被注册"
        )
    
    hashed_password = get_password_hash(user_data.password)
    new_user = User(
        username=user_data.username,
        email=user_data.email,
        password_hash=hashed_password
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    
    access_token = create_access_token(data={"user_id": new_user.id})
    return {"access_token": access_token, "token_type": "bearer"}


@app.post("/api/login", response_model=Token)
async def login(user_data: UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == user_data.username).first()
    if not user or not verify_password(user_data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="用户名或密码错误",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    access_token = create_access_token(data={"user_id": user.id})
    return {"access_token": access_token, "token_type": "bearer"}


@app.get("/api/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@app.get("/api/users", response_model=List[UserList])
async def get_users(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin)
):
    users = db.query(User).all()
    result = []
    for user in users:
        article_count = len(user.articles)
        result.append(UserList(
            id=user.id,
            username=user.username,
            email=user.email,
            is_admin=user.is_admin,
            created_at=user.created_at,
            article_count=article_count
        ))
    return result


@app.delete("/api/users/{user_id}")
async def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_admin)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="用户不存在"
        )
    if user.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="不能删除自己"
        )
    db.delete(user)
    db.commit()
    return {"message": "用户已删除"}


@app.post("/api/articles", response_model=ArticleResponse)
async def create_article(
    article_data: ArticleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    new_article = Article(
        title=article_data.title,
        content=article_data.content,
        author_id=current_user.id
    )
    db.add(new_article)
    db.commit()
    db.refresh(new_article)
    
    return ArticleResponse(
        id=new_article.id,
        title=new_article.title,
        content=new_article.content,
        author_id=new_article.author_id,
        author_name=new_article.author.username,
        created_at=new_article.created_at,
        updated_at=new_article.updated_at
    )


@app.get("/api/articles", response_model=List[ArticleList])
async def get_articles(db: Session = Depends(get_db)):
    articles = db.query(Article).order_by(Article.created_at.desc()).all()
    result = []
    for article in articles:
        result.append(ArticleList(
            id=article.id,
            title=article.title,
            author_id=article.author_id,
            author_name=article.author.username,
            created_at=article.created_at,
            updated_at=article.updated_at
        ))
    return result


@app.get("/api/articles/my", response_model=List[ArticleList])
async def get_my_articles(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    articles = db.query(Article).filter(
        Article.author_id == current_user.id
    ).order_by(Article.created_at.desc()).all()
    result = []
    for article in articles:
        result.append(ArticleList(
            id=article.id,
            title=article.title,
            author_id=article.author_id,
            author_name=article.author.username,
            created_at=article.created_at,
            updated_at=article.updated_at
        ))
    return result


@app.get("/api/articles/{article_id}", response_model=ArticleResponse)
async def get_article(article_id: int, db: Session = Depends(get_db)):
    article = db.query(Article).filter(Article.id == article_id).first()
    if not article:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文章不存在"
        )
    return ArticleResponse(
        id=article.id,
        title=article.title,
        content=article.content,
        author_id=article.author_id,
        author_name=article.author.username,
        created_at=article.created_at,
        updated_at=article.updated_at
    )


@app.put("/api/articles/{article_id}", response_model=ArticleResponse)
async def update_article(
    article_id: int,
    article_data: ArticleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    article = db.query(Article).filter(Article.id == article_id).first()
    if not article:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文章不存在"
        )
    if article.author_id != current_user.id and not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="无权修改此文章"
        )
    
    if article_data.title is not None:
        article.title = article_data.title
    if article_data.content is not None:
        article.content = article_data.content
    article.updated_at = datetime.now(timezone.utc)
    
    db.commit()
    db.refresh(article)
    
    return ArticleResponse(
        id=article.id,
        title=article.title,
        content=article.content,
        author_id=article.author_id,
        author_name=article.author.username,
        created_at=article.created_at,
        updated_at=article.updated_at
    )


@app.delete("/api/articles/{article_id}")
async def delete_article(
    article_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    article = db.query(Article).filter(Article.id == article_id).first()
    if not article:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="文章不存在"
        )
    if article.author_id != current_user.id and not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="无权删除此文章"
        )
    
    db.delete(article)
    db.commit()
    return {"message": "文章已删除"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
