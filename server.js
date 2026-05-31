require('dotenv').config();
const express = require('express');
const multer = require('multer');
const axios = require('axios');
const session = require('express-session');
const path = require('path');

const app = express();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('只允许上传图片文件'));
  }
});

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'tuoling-fallback-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7天
    httpOnly: true,
    sameSite: 'lax'
  }
}));

app.use(express.static(path.join(__dirname, 'public')));

// 登录
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const validUser = process.env.LOGIN_USERNAME || 'admin';
  const validPass = process.env.LOGIN_PASSWORD || 'tuoling2024';
  if (username === validUser && password === validPass) {
    req.session.loggedIn = true;
    req.session.username = username;
    res.json({ success: true });
  } else {
    res.json({ success: false, message: '账号或密码错误' });
  }
});

// 退出
app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

// 检查登录状态
app.get('/api/session', (req, res) => {
  res.json({ loggedIn: !!req.session.loggedIn, username: req.session.username || '' });
});

// 认证中间件
function requireAuth(req, res, next) {
  if (req.session.loggedIn) return next();
  res.status(401).json({ error: '请先登录' });
}

// OCR 识别接口（使用 OpenAI 兼容模式，兼容性最佳）
app.post('/api/ocr', requireAuth, upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: '未收到图片' });

  const docType = req.body.docType || 'idcard';
  const imageBase64 = req.file.buffer.toString('base64');
  const mimeType = req.file.mimetype || 'image/jpeg';

  const prompt = docType === 'idcard'
    ? `你是一个证件信息提取助手。请仔细识别这张中国居民身份证图片，提取姓名和18位身份证号码。
只返回如下JSON，不要任何其他内容：{"name":"姓名","number":"18位身份证号"}`
    : `你是一个证件信息提取助手。请仔细识别这张护照图片，提取以下两个字段：
1. 姓名：中国护照取中文姓名；外国护照取英文姓名（SURNAME GIVENNAME格式）。
2. 护照号码：位于护照右上角或MRZ机读码区第二行开头的编号。
   - 中国护照格式：1个字母+8位数字，例如 E12345678、G98765432
   - MRZ第二行前9位即为护照号（去掉尾部的<符号）
   - 注意区分字母O和数字0、字母I和数字1
只返回如下JSON，不要任何其他内容：{"name":"姓名","number":"护照号码"}`;

  try {
    const response = await axios.post(
      'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
      {
        model: 'qwen-vl-max',
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${imageBase64}` }
              },
              { type: 'text', text: prompt }
            ]
          }
        ],
        max_tokens: 256
      },
      {
        headers: {
          'Authorization': `Bearer ${process.env.DASHSCOPE_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 60000
      }
    );

    const rawText = response.data?.choices?.[0]?.message?.content || '';
    console.log('OCR raw response:', rawText);

    let name = '', number = '';
    try {
      const jsonMatch = rawText.match(/\{[\s\S]*?\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        name   = (parsed.name   || '').trim();
        number = (parsed.number || '').trim().toUpperCase();
      }
    } catch (e) {
      const nameMatch = rawText.match(/"name"\s*:\s*"([^"]+)"/);
      const numMatch  = rawText.match(/"number"\s*:\s*"([^"]+)"/);
      if (nameMatch) name   = nameMatch[1].trim();
      if (numMatch)  number = numMatch[1].trim().toUpperCase();
    }

    // 护照号后处理：去掉空格和 MRZ 的 < 符号，修正 OCR 常见混淆（数字位 O→0、I→1）
    if (docType === 'passport' && number) {
      const cleaned = number.replace(/[\s<]/g, '');
      // 匹配：首位字母 + 后续6-8位（可能含字母/数字，来自OCR混淆）
      const m = cleaned.match(/([A-Z])([A-Z0-9]{7,8})/);
      if (m) {
        const digits = m[2].replace(/O/g, '0').replace(/I/g, '1');
        number = m[1] + digits;
      } else {
        number = cleaned;
      }
    }

    res.json({ success: true, name, number, rawText });

  } catch (err) {
    const apiErr = err.response?.data;
    console.error('OCR Error:', JSON.stringify(apiErr) || err.message);
    // 把完整错误信息返回给前端，方便排查
    const errMsg = apiErr?.error?.message || apiErr?.message || err.message || 'OCR识别失败';
    res.status(500).json({ error: errMsg, detail: JSON.stringify(apiErr) });
  }
});

// 404 fallback → 返回前端页面（SPA）
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ 驼铃传奇收票系统已启动: http://localhost:${PORT}`);
  console.log(`   环境: ${process.env.NODE_ENV || 'development'}`);
  console.log(`   登录账号: ${process.env.LOGIN_USERNAME || 'admin'}`);
});
