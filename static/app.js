const API_BASE = '';

async function fetchAPI(url, options = {}) {
    const token = localStorage.getItem('token');
    const headers = {
        'Content-Type': 'application/json',
        ...options.headers
    };
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }
    const response = await fetch(API_BASE + url, {
        ...options,
        headers
    });
    return response;
}

function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => {
        toast.remove();
    }, 3000);
}

function isLoggedIn() {
    return localStorage.getItem('token') !== null;
}

function getCurrentUser() {
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
}

function setAuth(token, user) {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
}

function clearAuth() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
}

function logout() {
    clearAuth();
    window.location.href = '/login';
}

function formatDate(dateString) {
    let date;
    if (typeof dateString === 'string') {
        if (!dateString.endsWith('Z') && !dateString.includes('+') && !dateString.includes('-') && dateString.length > 10) {
            dateString = dateString + 'Z';
        }
        date = new Date(dateString);
    } else {
        date = new Date(dateString);
    }
    
    if (isNaN(date.getTime())) {
        return dateString;
    }
    
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    
    return `${year}/${month}/${day} ${hours}:${minutes}:${seconds}`;
}

function copyToClipboard(text) {
    return navigator.clipboard.writeText(text);
}

function redirectIfNotLoggedIn() {
    if (!isLoggedIn()) {
        window.location.href = '/login';
    }
}

function redirectIfNotAdmin() {
    const user = getCurrentUser();
    if (!user || !user.is_admin) {
        window.location.href = '/';
    }
}

async function loadUserInfo() {
    if (!isLoggedIn()) return;
    try {
        const response = await fetchAPI('/api/me');
        if (response.ok) {
            const user = await response.json();
            localStorage.setItem('user', JSON.stringify(user));
        } else if (response.status === 401) {
            clearAuth();
        }
    } catch (e) {
        console.error('加载用户信息失败', e);
    }
}

function renderNav() {
    const user = getCurrentUser();
    const navLinks = document.getElementById('nav-links');
    if (!navLinks) return;
    
    let html = '<a href="/articles">文章列表</a>';
    
    if (user) {
        html += '<a href="/article/create">发表文章</a>';
        if (user.is_admin) {
            html += '<a href="/admin">用户管理</a>';
        }
        html += `
            <div class="user-info">
                <span>${user.username}${user.is_admin ? ' (管理员)' : ''}</span>
                <button class="btn-logout" onclick="logout()">退出</button>
            </div>
        `;
    } else {
        html += '<a href="/login">登录</a><a href="/register">注册</a>';
    }
    
    navLinks.innerHTML = html;
}
