# 驼铃传奇收票系统 - 阿里云部署指南

## 本地开发

```bash
# 1. 安装依赖
npm install

# 2. 复制并填写环境变量
cp .env.example .env
# 编辑 .env，填入真实的 API Key 和账号密码

# 3. 启动开发服务器
npm run dev   # 或 npm start

# 访问 http://localhost:3000
```

## 阿里百炼 API Key 获取

1. 登录 https://bailian.console.aliyun.com/
2. 左侧菜单 → API Key 管理 → 创建 API Key
3. 将 API Key 填入 `.env` 文件的 `DASHSCOPE_API_KEY` 字段

## 阿里云服务器部署

### 1. 服务器配置（推荐）
- ECS 实例：1核2G 及以上
- 操作系统：Ubuntu 22.04 / CentOS 7+
- 开放端口：80（HTTP）或 443（HTTPS）

### 2. 上传代码到服务器

```bash
# 方式一：SCP 上传
scp -r ./tuolingchuanqi root@你的服务器IP:/opt/

# 方式二：Git
git init && git add . && git commit -m "init"
# 在服务器上 git clone
```

### 3. 服务器环境配置

```bash
# 安装 Node.js 18+
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# 安装 PM2（进程管理器）
npm install -g pm2

# 进入项目目录
cd /opt/tuolingchuanqi

# 安装依赖
npm install --production

# 创建 .env 文件（填入真实配置）
cp .env.example .env
nano .env

# 创建日志目录
mkdir -p logs

# 启动应用
pm2 start ecosystem.config.js --env production

# 开机自启
pm2 startup
pm2 save
```

### 4. Nginx 反向代理（可选，支持80端口）

```nginx
server {
    listen 80;
    server_name 你的域名或IP;

    # 文件上传大小限制
    client_max_body_size 20M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 120s;
    }
}
```

```bash
# 安装 Nginx
sudo apt install nginx
sudo nano /etc/nginx/sites-available/tuolingchuanqi
# 粘贴上方配置
sudo ln -s /etc/nginx/sites-available/tuolingchuanqi /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 5. 常用运维命令

```bash
pm2 status           # 查看进程状态
pm2 logs tuolingchuanqi  # 查看日志
pm2 restart tuolingchuanqi  # 重启
pm2 stop tuolingchuanqi     # 停止
```

## 账号密码修改

修改 `.env` 文件中的 `LOGIN_USERNAME` 和 `LOGIN_PASSWORD`，然后 `pm2 restart tuolingchuanqi`。

## 安全建议

- 务必修改 `SESSION_SECRET` 为随机字符串
- 生产环境强烈建议配置 HTTPS（可用阿里云 SSL 证书）
- 定期轮换 API Key
