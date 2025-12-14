import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { exec } from 'node:child_process';
import util from 'node:util';
import ffmpeg from 'fluent-ffmpeg';

// 检查 Windows 下是否有 NVIDIA 显卡支持
let hasNvidia = false;
if (process.platform === 'win32') {
  try {
    const { execSync } = await import('node:child_process');
    const out = execSync('nvidia-smi -L', { encoding: 'utf-8' });
    if (out && out.toLowerCase().includes('gpu')) {
      hasNvidia = true;
      console.log('检测到 NVIDIA 显卡，已启用硬件加速适配');
    }
  } catch (e) {
    hasNvidia = false;
    console.log('未检测到 NVIDIA 显卡或 nvidia-smi 不可用，使用 CPU 解码/编码');
  }
}

// Try to find ffmpeg in common locations if not in PATH
const possibleFfmpegPaths = process.platform === 'win32' 
  ? [
      path.join(process.cwd(), 'ffmpeg', 'bin', 'ffmpeg.exe'),
      path.join(process.resourcesPath || '', 'ffmpeg', 'bin', 'ffmpeg.exe'),
      'C:\\ffmpeg\\bin\\ffmpeg.exe',
      'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe'
    ]
  : [
      '/usr/local/bin/ffmpeg',
      '/opt/homebrew/bin/ffmpeg',
      '/usr/bin/ffmpeg'
    ];

// Check if ffmpeg is in PATH
const whichCommand = process.platform === 'win32' ? 'where ffmpeg' : 'which ffmpeg';
exec(whichCommand, (err, stdout) => {
  if (err || !stdout.trim()) {
    console.log('ffmpeg not found in PATH, checking common locations...');
    for (const p of possibleFfmpegPaths) {
      if (existsSync(p)) {
        console.log(`Found ffmpeg at ${p}`);
        ffmpeg.setFfmpegPath(p);
        break;
      }
    }
  } else {
    const ffmpegPath = stdout.trim().split('\n')[0]; // 在 Windows 上 where 可能返回多个路径
    console.log(`Using ffmpeg from PATH: ${ffmpegPath}`);
    ffmpeg.setFfmpegPath(ffmpegPath);
  }
});

const execPromise = util.promisify(exec);
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;
const CONTENT_ROOT = path.resolve(
  process.cwd(),
  process.env.CONTENT_ROOT || path.join('..', 'contents')
); // 确保为绝对路径
const NOVEL_ROOT = path.resolve(process.cwd(), '..', 'novel');
const THUMBNAIL_ROOT = path.resolve(process.cwd(), 'thumbnails');
const DATA_DIR = path.resolve(process.cwd(), 'data');
const CATEGORIES_FILE = path.join(DATA_DIR, 'categories.json');
const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.json');
const NOVEL_SUMMARIES_FILE = path.join(DATA_DIR, 'novel_summaries.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

// 运行时配置（可通过API修改）
let RUNTIME_CONFIG = {
  grokApiKey: process.env.GROK_API_KEY || process.env.XAI_API_KEY || '',
  grokApiBase: process.env.GROK_API_BASE || 'https://api.x.ai/v1/chat/completions',
  grokModel: process.env.GROK_MODEL || 'grok-2-vision-1212',
  novelSummaryModel: process.env.NOVEL_SUMMARY_MODEL || 'google/gemini-2.5-flash-lite',
  contentRoot: process.env.CONTENT_ROOT || path.join('..', 'contents'),
  novelRoot: process.env.NOVEL_ROOT || path.join('..', 'novel')
};

async function loadConfig() {
  try {
    const data = await fs.readFile(CONFIG_FILE, 'utf-8');
    const saved = JSON.parse(data);
    // 合并配置，环境变量优先级最高（如果已设置）
    RUNTIME_CONFIG = {
      grokApiKey: process.env.GROK_API_KEY || process.env.XAI_API_KEY || saved.grokApiKey || '',
      grokApiBase: process.env.GROK_API_BASE || saved.grokApiBase || 'https://api.x.ai/v1/chat/completions',
      grokModel: process.env.GROK_MODEL || saved.grokModel || 'grok-2-vision-1212',
      novelSummaryModel: process.env.NOVEL_SUMMARY_MODEL || saved.novelSummaryModel || 'google/gemini-2.5-flash-lite',
      contentRoot: process.env.CONTENT_ROOT || saved.contentRoot || path.join('..', 'contents'),
      novelRoot: process.env.NOVEL_ROOT || saved.novelRoot || path.join('..', 'novel')
    };
    console.log('配置已加载');
  } catch (err) {
    console.log('使用默认配置（配置文件不存在或无效）');
  }
}

async function saveConfig() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  // 保存时不保存敏感的API Key到文件（除非用户明确设置）
  const toSave = { ...RUNTIME_CONFIG };
  await fs.writeFile(CONFIG_FILE, JSON.stringify(toSave, null, 2));
}

// 获取当前有效的API Key
function getApiKey() {
  return RUNTIME_CONFIG.grokApiKey || process.env.GROK_API_KEY || process.env.XAI_API_KEY || '';
}

// 获取当前有效的API Endpoint
function getApiEndpoint() {
  return RUNTIME_CONFIG.grokApiBase || process.env.GROK_API_BASE || 'https://api.x.ai/v1/chat/completions';
}

// 获取当前有效的模型
function getModel() {
  return RUNTIME_CONFIG.grokModel || process.env.GROK_MODEL || 'grok-2-vision-1212';
}

function getNovelSummaryModel() {
  return RUNTIME_CONFIG.novelSummaryModel || process.env.NOVEL_SUMMARY_MODEL || 'google/gemini-2.5-flash-lite';
}

const allowedVideoExt = ['.mp4', '.mov', '.mkv', '.avi'];
const allowedImageExt = ['.jpg', '.jpeg', '.png', '.webp'];
const SNAPSHOT_POINTS = [
  { label: 'front', ts: '5%' },
  { label: 'mid', ts: '50%' },
  { label: 'back', ts: '90%' }
];

// Load categories from file or env
let ALLOWED_CATEGORIES = ['私人', '18+', '未分类'];
let FEEDBACKS = {};
let NOVEL_SUMMARIES = {};

// 文件上传状态管理
const UPLOAD_TEMP_DIR = path.resolve(process.cwd(), 'uploads', 'temp');
const UPLOAD_STATUS = new Map(); // 存储上传状态 { uploadId -> { filename, chunks: Set, totalChunks, type, category } }

async function loadCategories() {
  try {
    const data = await fs.readFile(CATEGORIES_FILE, 'utf-8');
    ALLOWED_CATEGORIES = JSON.parse(data);
  } catch (err) {
    // If file doesn't exist, use default or env
    const envCats = process.env.CATEGORIES?.split(',').map(s => s.trim()).filter(Boolean);
    if (envCats) ALLOWED_CATEGORIES = envCats;
    // Save to file
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(CATEGORIES_FILE, JSON.stringify(ALLOWED_CATEGORIES));
  }
}
async function loadFeedback() {
  try {
    const data = await fs.readFile(FEEDBACK_FILE, 'utf-8');
    FEEDBACKS = JSON.parse(data);
  } catch (err) {
    FEEDBACKS = {};
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(FEEDBACK_FILE, JSON.stringify(FEEDBACKS, null, 2));
  }
}
async function saveFeedback() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(FEEDBACK_FILE, JSON.stringify(FEEDBACKS, null, 2));
}

async function loadNovelSummaries() {
  try {
    const data = await fs.readFile(NOVEL_SUMMARIES_FILE, 'utf-8');
    NOVEL_SUMMARIES = JSON.parse(data);
  } catch (err) {
    NOVEL_SUMMARIES = {};
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(NOVEL_SUMMARIES_FILE, JSON.stringify(NOVEL_SUMMARIES, null, 2));
  }
}

async function saveNovelSummaries() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(NOVEL_SUMMARIES_FILE, JSON.stringify(NOVEL_SUMMARIES, null, 2));
}

function getFeedback(videoId) {
  return FEEDBACKS[videoId];
}
function getFeedbackExamples(limit = 6) {
  return Object.entries(FEEDBACKS)
    .sort((a, b) => (b[1].updatedAt || '').localeCompare(a[1].updatedAt || ''))
    .slice(0, limit)
    .map(([id, info]) => ({
      id,
      category: info.category,
      note: info.note,
      title: info.title
    }));
}
function upsertFeedback(video, category, note = '', summary = null) {
  const normalized = normalizeCategory(category);
  const existing = FEEDBACKS[video.id] || {};
  const payload = {
    ...existing,
    category: normalized,
    note,
    title: video?.title || '',
    updatedAt: new Date().toISOString()
  };
  // 如果传入了 summary，更新它
  if (summary !== null) {
    payload.summary = summary;
  }
  FEEDBACKS[video.id] = payload;
  video.category = normalized;
  video.lockedByFeedback = true;
  return payload;
}

// 保存或更新简介到本地
function saveSummaryToFeedback(videoId, summary) {
  const existing = FEEDBACKS[videoId] || {};
  FEEDBACKS[videoId] = {
    ...existing,
    summary,
    updatedAt: new Date().toISOString()
  };
}
// Initial load
await loadConfig();
await loadCategories();
await loadFeedback();

const upload = multer({
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/contents', express.static(CONTENT_ROOT));
app.use('/thumbnails', express.static(THUMBNAIL_ROOT));

let videos = [];

// 动态获取默认分类
function getDefaultCategory() {
  if (ALLOWED_CATEGORIES.includes('未分类')) return '未分类';
  if (ALLOWED_CATEGORIES.includes('其他')) return '其他';
  return ALLOWED_CATEGORIES[0] || '未分类';
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'video-ai-backend' });
});

// --- 配置 API ---
app.get('/api/config', (_req, res) => {
  // 返回配置（API Key 只返回是否已设置，不返回实际值）
  res.json({
    grokApiKey: RUNTIME_CONFIG.grokApiKey ? '******' : '',
    grokApiBase: RUNTIME_CONFIG.grokApiBase,
    grokModel: RUNTIME_CONFIG.grokModel,
    novelSummaryModel: RUNTIME_CONFIG.novelSummaryModel,
    contentRoot: RUNTIME_CONFIG.contentRoot,
    novelRoot: RUNTIME_CONFIG.novelRoot,
    hasApiKey: !!getApiKey()
  });
});

app.post('/api/config', async (req, res) => {
  try {
    const { grokApiKey, grokApiBase, grokModel, novelSummaryModel } = req.body || {};
    
    // 只更新提供的字段
    if (grokApiKey !== undefined && grokApiKey !== '******') {
      RUNTIME_CONFIG.grokApiKey = grokApiKey;
    }
    if (grokApiBase !== undefined) {
      RUNTIME_CONFIG.grokApiBase = grokApiBase;
    }
    if (grokModel !== undefined) {
      RUNTIME_CONFIG.grokModel = grokModel;
    }
    if (novelSummaryModel !== undefined) {
      RUNTIME_CONFIG.novelSummaryModel = novelSummaryModel;
    }
    
    await saveConfig();
    
    res.json({
      ok: true,
      config: {
        grokApiKey: RUNTIME_CONFIG.grokApiKey ? '******' : '',
        grokApiBase: RUNTIME_CONFIG.grokApiBase,
        grokModel: RUNTIME_CONFIG.grokModel,
        novelSummaryModel: RUNTIME_CONFIG.novelSummaryModel,
        hasApiKey: !!getApiKey()
      }
    });
  } catch (err) {
    console.error('保存配置失败', err);
    res.status(500).json({ error: 'save_config_failed', details: err.message });
  }
});

// 测试 API 连接
app.post('/api/config/test', async (req, res) => {
  try {
    const apiKey = getApiKey();
    if (!apiKey) {
      return res.json({ ok: false, error: '未配置 API Key' });
    }
    
    const endpoint = getApiEndpoint();
    const model = getModel();
    
    // 发送简单测试请求
    const testResp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Hello' }],
        max_tokens: 5
      })
    });
    
    if (testResp.ok) {
      res.json({ ok: true, message: 'API 连接成功' });
    } else {
      const errText = await testResp.text();
      res.json({ ok: false, error: `API 错误 ${testResp.status}: ${errText.substring(0, 200)}` });
    }
  } catch (err) {
    res.json({ ok: false, error: err.message });
  }
});

app.get('/api/videos', (req, res) => {
  const { q, category } = req.query;
  const query = (q || '').toLowerCase();
  const filtered = videos.filter(v => {
    const matchQuery = query
      ? v.title.toLowerCase().includes(query) ||
        v.tags.some(t => t.toLowerCase().includes(query)) ||
        (v.description || '').toLowerCase().includes(query)
      : true;
    const matchCategory = category ? v.category === category : true;
    return matchQuery && matchCategory;
  });
  res.json({ items: filtered });
});

app.get('/api/categories', (_req, res) => {
  res.json({ items: ALLOWED_CATEGORIES });
});

app.post('/api/categories', async (req, res) => {
  const { name } = req.body;
  if (!name || typeof name !== 'string') return res.status(400).json({ error: 'invalid_name' });
  if (ALLOWED_CATEGORIES.includes(name)) return res.json({ items: ALLOWED_CATEGORIES });
  
  ALLOWED_CATEGORIES.push(name);
  await fs.writeFile(CATEGORIES_FILE, JSON.stringify(ALLOWED_CATEGORIES));
  res.json({ items: ALLOWED_CATEGORIES });
});

app.delete('/api/categories/:name', async (req, res) => {
  const { name } = req.params;
  if (!ALLOWED_CATEGORIES.includes(name)) return res.status(404).json({ error: 'not_found' });
  
  ALLOWED_CATEGORIES = ALLOWED_CATEGORIES.filter(c => c !== name);
  await fs.writeFile(CATEGORIES_FILE, JSON.stringify(ALLOWED_CATEGORIES));
  res.json({ items: ALLOWED_CATEGORIES });
});

app.post('/api/videos/:id/thumbnail', upload.single('thumbnail'), async (req, res) => {
  const { id } = req.params;
  const item = videos.find(v => v.id === id);
  if (!item) return res.status(404).json({ error: 'not_found' });

  if (!req.file) return res.status(400).json({ error: 'no_file' });

  const ext = path.extname(req.file.originalname) || '.jpg';
  const thumbName = `${id}_custom${ext}`;
  const absThumbPath = path.join(THUMBNAIL_ROOT, thumbName);

  try {
    await fs.writeFile(absThumbPath, req.file.buffer);
    item.thumbnail = `/thumbnails/${thumbName}`;
    res.json({ item });
  } catch (err) {
    console.error('Save thumbnail failed', err);
    res.status(500).json({ error: 'save_failed' });
  }
});

app.patch('/api/videos/:id', (req, res) => {
  const { id } = req.params;
  const { category } = req.body || {};
  if (category && !ALLOWED_CATEGORIES.includes(category)) {
    return res.status(400).json({ error: 'invalid_category' });
  }
  const item = videos.find(v => v.id === id);
  if (!item) return res.status(404).json({ error: 'not_found' });
  if (category) item.category = category;
  res.json({ item });
});

// 解锁视频，允许 AI 重新分类
app.post('/api/videos/:id/unlock', async (req, res) => {
  const { id } = req.params;
  const item = videos.find(v => v.id === id);
  if (!item) return res.status(404).json({ error: 'not_found' });
  
  try {
    // 从 FEEDBACKS 中删除该视频的锁定记录
    if (FEEDBACKS[id]) {
      delete FEEDBACKS[id];
      await saveFeedback();
    }
    
    item.lockedByFeedback = false;
    
    res.json({ ok: true, message: '已解锁' });
  } catch (err) {
    console.error('解锁失败', err);
    res.status(500).json({ error: 'unlock_failed', details: err.message });
  }
});

// 用户反馈，锁定分类
app.post('/api/feedback', async (req, res) => {
  const { videoId, category, note = '' } = req.body || {};
  if (!videoId || !category) {
    return res.status(400).json({ error: 'missing_params' });
  }
  const item = videos.find(v => v.id === videoId);
  if (!item) return res.status(404).json({ error: 'not_found' });
  if (!ALLOWED_CATEGORIES.includes(category)) {
    return res.status(400).json({ error: 'invalid_category' });
  }
  try {
    const payload = upsertFeedback(item, category, note);
    await saveFeedback();
    res.json({ ok: true, item, feedback: payload });
  } catch (err) {
    console.error('保存反馈失败', err);
    res.status(500).json({ error: 'save_feedback_failed', details: err.message });
  }
});

// 生成或保存简介（支持手工输入或AI总结当前帧）
app.post('/api/videos/:id/summary', async (req, res) => {
  const { id } = req.params;
  const { image, summary, filename } = req.body || {};
  const video = videos.find(v => v.id === id);
  if (!video) return res.status(404).json({ error: 'not_found' });

  try {
    let finalSummary = summary;
    if (!finalSummary) {
      if (!image) return res.status(400).json({ error: 'image_required' });
      finalSummary = await generateSummaryFromImage(image, filename || video.title);
    }
    video.summary = finalSummary;
    
    // 持久化到本地文件
    saveSummaryToFeedback(id, finalSummary);
    await saveFeedback();
    
    res.json({ ok: true, summary: finalSummary });
  } catch (err) {
    console.error('生成简介失败', err);
    res.status(500).json({ error: 'summary_failed', details: err.message });
  }
});

app.post('/api/classify', async (req, res) => {
  const { imageUrl, prompt, videoId } = req.body || {};

  try {
    // 实时重新加载分类列表以确保使用最新分类
    await loadCategories();
    
    const imageUrls = Array.isArray(imageUrl) ? imageUrl : imageUrl ? [imageUrl] : [];
    let classification = null;
    let targetVideo = null;
    
    if (videoId) {
      targetVideo = videos.find(v => v.id === videoId);
      if (targetVideo) {
        const isVideo = (targetVideo.tags || []).includes('视频');
        if (isVideo) {
          classification = await classifyVideoItem(targetVideo, { forceReclassify: true, userPrompt: prompt });
        } else {
          // 图片：如未显式提供 imageUrl 则从本地文件读取
          if (!imageUrls.length) {
            const rel = Buffer.from(targetVideo.id, 'base64url').toString();
            const absPath = path.join(CONTENT_ROOT, rel);
            imageUrls.push(await fileToDataUrl(absPath, 'image/jpeg'));
          }
        }
      }
    }
    
    if (!classification) {
      if (!imageUrls.length) {
        return res.status(400).json({ error: 'imageUrl is required' });
      }
      classification = await classifyScreenshot(imageUrls, prompt);
    }
    
    // 如果提供了 videoId，自动更新视频分类
    if (videoId && classification && classification.category && targetVideo) {
      const normalized = normalizeCategory(classification.category);
      if (ALLOWED_CATEGORIES.includes(normalized)) {
        targetVideo.category = normalized;
        classification.category = normalized;
        console.log(`AI 自动更新分类: ${targetVideo.title} -> ${normalized}`);
      }
    }
    
    res.json({ classification });
  } catch (err) {
    console.error('Classification failed', err);
    res.status(500).json({ error: 'classification_failed', details: err.message });
  }
});

// 重新提交所有缩略图给 AI 重新分类（前/中/后帧）
// 已锁定的视频不会被重新分析
app.post('/api/reclassify-all', async (_req, res) => {
  try {
    const resync = await resyncContent();
    const { successCount, failCount, skippedCount } = await processBackgroundTasks({ forceReclassify: true });
    res.json({ ok: true, successCount, failCount, skippedCount, resync });
  } catch (err) {
    console.error('批量重新分类失败', err);
    res.status(500).json({ error: 'reclassify_failed', details: err.message });
  }
});

app.get('/api/stream/:id', (req, res) => {
  const { id } = req.params;
  const { preview } = req.query;
  const item = videos.find(v => v.id === id);
  if (!item) return res.status(404).send('Not found');

  const rel = Buffer.from(id, 'base64url').toString();
  const absPath = path.join(CONTENT_ROOT, rel);

  if (preview === 'true') {
    res.contentType('video/mp4');
    const cmd = ffmpeg(absPath)
      .seekInput(0)
      .duration(5)
      .format('mp4')
      .size('320x?')
      .outputOptions('-movflags frag_keyframe+empty_moov');
    if (hasNvidia) {
      cmd.videoCodec('h264_nvenc');
      cmd.inputOptions('-hwaccel', 'cuda');
    } else {
      cmd.videoCodec('libx264');
    }
    cmd.on('error', (err) => {
      if (err.message !== 'Output stream closed') console.error('Preview error', err);
    })
    .pipe(res, { end: true });
    return;
  }

  const ext = path.extname(absPath).toLowerCase();
  const needsTranscode = !['.mp4', '.webm', '.mov'].includes(ext);

  if (needsTranscode) {
    res.contentType('video/mp4');
    const cmd = ffmpeg(absPath)
      .format('mp4')
      .audioCodec('aac')
      .outputOptions('-movflags frag_keyframe+empty_moov');
    if (hasNvidia) {
      cmd.videoCodec('h264_nvenc');
      cmd.inputOptions('-hwaccel', 'cuda');
    } else {
      cmd.videoCodec('libx264');
    }
    cmd.on('error', (err) => {
      if (err.message !== 'Output stream closed') console.error('Transcode error', err);
    })
    .pipe(res, { end: true });
  } else {
    res.sendFile(absPath);
  }
});

// --- Novel Routes ---

app.get('/api/novels', async (req, res) => {
  try {
    if (!existsSync(NOVEL_ROOT)) {
      await fs.mkdir(NOVEL_ROOT, { recursive: true });
    }
    const files = await fs.readdir(NOVEL_ROOT);
    const novels = [];
    for (const file of files) {
      const absPath = path.join(NOVEL_ROOT, file);
      const stat = await fs.stat(absPath);
      const ext = path.extname(file).toLowerCase();
      
      if (stat.isDirectory() && ext === '.rtfd') {
        novels.push({
          name: file,
          path: file,
          type: 'rtfd'
        });
      } else if (stat.isFile()) {
        if (['.txt', '.md', '.rtf'].includes(ext)) {
          novels.push({
            name: file,
            path: file,
            type: ext.substring(1)
          });
        }
      }
    }
    res.json({ items: novels });
  } catch (err) {
    console.error('Failed to list novels', err);
    res.status(500).json({ error: 'list_novels_failed' });
  }
});

app.get('/api/novels/:filename', async (req, res) => {
  const { filename } = req.params;
  // Basic security check
  if (filename.includes('..') || filename.includes('/')) {
    return res.status(400).json({ error: 'invalid_filename' });
  }
  
  const absPath = path.join(NOVEL_ROOT, filename);
  if (!existsSync(absPath)) {
    return res.status(404).json({ error: 'not_found' });
  }

  try {
    const ext = path.extname(filename).toLowerCase();
    
    if (ext === '.rtf' || ext === '.rtfd') {
      // Use textutil to convert to TXT (plain text) to unify rendering style
      const { stdout } = await execPromise(`textutil -convert txt -stdout "${absPath}"`);
      res.json({ content: stdout, type: 'text' });
    } else {
      // Default to text
      const content = await fs.readFile(absPath, 'utf-8');
      res.json({ content, type: 'text' });
    }
  } catch (err) {
    console.error('Failed to read novel', err);
    res.status(500).json({ error: 'read_novel_failed' });
  }
});

app.post('/api/novels/summarize', async (req, res) => {
  const { filename, forceRefresh } = req.body;
  if (!filename) return res.status(400).json({ error: 'missing_filename' });

  // Check cache first (unless forced)
  if (!forceRefresh && NOVEL_SUMMARIES[filename]) {
    return res.json({ summary: NOVEL_SUMMARIES[filename] });
  }

  const absPath = path.join(NOVEL_ROOT, filename);
  if (!existsSync(absPath)) return res.status(404).json({ error: 'not_found' });

  try {
    let content = '';
    const ext = path.extname(filename).toLowerCase();
    if (ext === '.rtf' || ext === '.rtfd') {
      const { stdout } = await execPromise(`textutil -convert txt -stdout "${absPath}"`);
      content = stdout;
    } else {
      content = await fs.readFile(absPath, 'utf-8');
    }

    // Truncate content for AI context (e.g., first 15k chars)
    const truncated = content.slice(0, 15000); 
    const summary = await generateNovelSummary(truncated);
    
    // Save to cache
    if (summary && summary !== 'AI 未返回内容' && !summary.includes('未配置 API Key')) {
      NOVEL_SUMMARIES[filename] = summary;
      await saveNovelSummaries();
    }
    
    res.json({ summary });
  } catch (err) {
    console.error('Summarize failed', err);
    res.status(500).json({ error: 'summarize_failed', details: err.message });
  }
});

async function generateNovelSummary(text) {
  const apiKey = getApiKey();
  if (!apiKey) return '未配置 API Key，无法生成简介';

  const body = {
    model: getNovelSummaryModel(),
    messages: [
      {
        role: 'system',
        content: '你是一个小说推荐专家。请总结这篇文章，要引用一些原文的精彩片段或文字，然后以一种介绍推销的语气来吸引读者阅读。'
      },
      {
        role: 'user',
        content: `请总结以下小说内容：\n\n${text}`
      }
    ],
    temperature: 0.7
  };

  const endpoint = getApiEndpoint();
  
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(body)
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`AI API error ${resp.status}: ${errText}`);
  }

  const data = await resp.json();
  return data?.choices?.[0]?.message?.content || 'AI 未返回内容';
}

// --- Fix Thumbnails API ---
app.post('/api/fix-thumbnails', async (req, res) => {
  console.log('开始修复所有缩略图...');
  let success = 0;
  let failed = 0;

  for (const video of videos) {
    const isVideo = (video.tags || []).includes('视频');
    if (!isVideo) continue;

    try {
      // Delete existing thumbnails first
      for (const point of SNAPSHOT_POINTS) {
        const fileName = `${video.id}_${point.label}.jpg`;
        const absPath = path.join(THUMBNAIL_ROOT, fileName);
        if (existsSync(absPath)) {
          await fs.unlink(absPath).catch(() => {});
        }
      }

      // Regenerate
      const frameInfo = await ensureVideoFrames(video);
      if (frameInfo.primaryThumbUrl) {
        video.thumbnail = frameInfo.primaryThumbUrl;
        success++;
      } else {
        failed++;
      }
    } catch (err) {
      console.error(`修复缩略图失败 ${video.title}:`, err.message);
      failed++;
    }
  }

  console.log(`缩略图修复完成，成功: ${success}, 失败: ${failed}`);
  res.json({ ok: true, success, failed });
});

// ==================== 文件上传 API ====================

// 初始化上传
app.post('/api/upload/init', async (req, res) => {
  try {
    const { filename, totalChunks, fileType, category = '未分类' } = req.body;
    
    if (!filename || !totalChunks || !fileType) {
      return res.status(400).json({ error: 'missing_params' });
    }
    
    // 验证文件类型
    const ext = path.extname(filename).toLowerCase();
    const validTypes = {
      video: ['.mp4', '.mov', '.mkv', '.avi', '.webm'],
      image: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
      novel: ['.txt', '.md', '.rtf']
    };
    
    const isValid = validTypes[fileType]?.includes(ext);
    if (!isValid) {
      return res.status(400).json({ error: 'invalid_file_type', fileType, ext });
    }
    
    // 生成上传ID
    const uploadId = uuidv4();
    
    // 创建临时目录
    const tempDir = path.join(UPLOAD_TEMP_DIR, uploadId);
    await fs.mkdir(tempDir, { recursive: true });
    
    // 存储上传状态
    UPLOAD_STATUS.set(uploadId, {
      filename,
      totalChunks: parseInt(totalChunks),
      chunks: new Set(),
      fileType,
      category,
      tempDir,
      createdAt: Date.now()
    });
    
    console.log(`上传初始化: ${filename} (${uploadId}), ${totalChunks} 个分片`);
    
    res.json({ uploadId, message: 'upload_initialized' });
  } catch (err) {
    console.error('上传初始化失败', err);
    res.status(500).json({ error: 'init_failed', details: err.message });
  }
});

// 上传分片
app.post('/api/upload/chunk', upload.single('chunk'), async (req, res) => {
  try {
    const { uploadId, chunkIndex } = req.body;
    
    if (!uploadId || chunkIndex === undefined || !req.file) {
      return res.status(400).json({ error: 'missing_params' });
    }
    
    const uploadState = UPLOAD_STATUS.get(uploadId);
    if (!uploadState) {
      return res.status(404).json({ error: 'upload_not_found' });
    }
    
    // 保存分片到临时目录
    const chunkPath = path.join(uploadState.tempDir, `chunk_${chunkIndex}`);
    await fs.writeFile(chunkPath, req.file.buffer);
    
    // 记录已上传的分片
    uploadState.chunks.add(parseInt(chunkIndex));
    
    const progress = (uploadState.chunks.size / uploadState.totalChunks * 100).toFixed(2);
    console.log(`分片上传: ${uploadId} - ${chunkIndex}/${uploadState.totalChunks} (${progress}%)`);
    
    res.json({
      ok: true,
      chunkIndex: parseInt(chunkIndex),
      uploadedChunks: uploadState.chunks.size,
      totalChunks: uploadState.totalChunks,
      progress: parseFloat(progress)
    });
  } catch (err) {
    console.error('分片上传失败', err);
    res.status(500).json({ error: 'chunk_upload_failed', details: err.message });
  }
});

// 查询上传状态（用于断点续传）
app.get('/api/upload/status/:uploadId', (req, res) => {
  try {
    const { uploadId } = req.params;
    const uploadState = UPLOAD_STATUS.get(uploadId);
    
    if (!uploadState) {
      return res.status(404).json({ error: 'upload_not_found' });
    }
    
    res.json({
      uploadId,
      filename: uploadState.filename,
      uploadedChunks: Array.from(uploadState.chunks).sort((a, b) => a - b),
      totalChunks: uploadState.totalChunks,
      progress: (uploadState.chunks.size / uploadState.totalChunks * 100).toFixed(2)
    });
  } catch (err) {
    console.error('查询上传状态失败', err);
    res.status(500).json({ error: 'status_query_failed', details: err.message });
  }
});

// 完成上传（合并分片）
app.post('/api/upload/complete', async (req, res) => {
  try {
    const { uploadId } = req.body;
    
    if (!uploadId) {
      return res.status(400).json({ error: 'missing_uploadId' });
    }
    
    const uploadState = UPLOAD_STATUS.get(uploadId);
    if (!uploadState) {
      return res.status(404).json({ error: 'upload_not_found' });
    }
    
    // 验证所有分片都已上传
    if (uploadState.chunks.size !== uploadState.totalChunks) {
      return res.status(400).json({
        error: 'incomplete_upload',
        uploaded: uploadState.chunks.size,
        total: uploadState.totalChunks
      });
    }
    
    console.log(`开始合并文件: ${uploadState.filename}`);
    
    // 确定目标目录
    let targetDir;
    if (uploadState.fileType === 'novel') {
      targetDir = NOVEL_ROOT;
    } else {
      // 视频和图片放到 contents 目录，如果有分类则创建分类子目录
      if (uploadState.category && uploadState.category !== '未分类') {
        targetDir = path.join(CONTENT_ROOT, uploadState.category);
      } else {
        targetDir = CONTENT_ROOT;
      }
    }
    
    await fs.mkdir(targetDir, { recursive: true });
    
    // 生成唯一文件名（避免覆盖）
    const ext = path.extname(uploadState.filename);
    const baseName = path.basename(uploadState.filename, ext);
    let finalFilename = uploadState.filename;
    let targetPath = path.join(targetDir, finalFilename);
    let counter = 1;
    
    while (existsSync(targetPath)) {
      finalFilename = `${baseName}_${counter}${ext}`;
      targetPath = path.join(targetDir, finalFilename);
      counter++;
    }
    
    // 合并分片
    const writeStream = createReadStream(path.join(uploadState.tempDir, 'chunk_0'));
    const chunks = Array.from(uploadState.chunks).sort((a, b) => a - b);
    
    // 使用流式合并避免内存问题
    const mergedData = [];
    for (const chunkIndex of chunks) {
      const chunkPath = path.join(uploadState.tempDir, `chunk_${chunkIndex}`);
      const chunkData = await fs.readFile(chunkPath);
      mergedData.push(chunkData);
    }
    
    await fs.writeFile(targetPath, Buffer.concat(mergedData));
    
    console.log(`文件合并完成: ${targetPath}`);
    
    // 清理临时文件
    await fs.rm(uploadState.tempDir, { recursive: true, force: true });
    UPLOAD_STATUS.delete(uploadId);
    
    // 如果是视频，生成缩略图
    if (uploadState.fileType === 'video') {
      try {
        await generateThumbnailForNewVideo(targetPath, finalFilename);
      } catch (thumbErr) {
        console.error('生成缩略图失败', thumbErr);
      }
    }
    
    // 重新扫描内容
    if (uploadState.fileType === 'novel') {
      // 刷新小说列表（前端需要手动刷新）
    } else {
      // 刷新视频/图片列表
      await hydrateFromDisk();
    }
    
    res.json({
      ok: true,
      message: 'upload_complete',
      filename: finalFilename,
      path: targetPath,
      fileType: uploadState.fileType
    });
  } catch (err) {
    console.error('文件合并失败', err);
    res.status(500).json({ error: 'merge_failed', details: err.message });
  }
});

// 取消上传
app.delete('/api/upload/:uploadId', async (req, res) => {
  try {
    const { uploadId } = req.params;
    const uploadState = UPLOAD_STATUS.get(uploadId);
    
    if (!uploadState) {
      return res.status(404).json({ error: 'upload_not_found' });
    }
    
    // 清理临时文件
    await fs.rm(uploadState.tempDir, { recursive: true, force: true });
    UPLOAD_STATUS.delete(uploadId);
    
    console.log(`上传已取消: ${uploadId}`);
    
    res.json({ ok: true, message: 'upload_cancelled' });
  } catch (err) {
    console.error('取消上传失败', err);
    res.status(500).json({ error: 'cancel_failed', details: err.message });
  }
});

// 生成缩略图的辅助函数
async function generateThumbnailForNewVideo(videoPath, filename) {
  const videoId = Buffer.from(path.relative(CONTENT_ROOT, videoPath)).toString('base64url');
  const thumbName = `${videoId}.jpg`;
  const thumbPath = path.join(THUMBNAIL_ROOT, thumbName);
  
  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .screenshots({
        timestamps: ['10%'],
        filename: thumbName,
        folder: THUMBNAIL_ROOT,
        size: '320x?'
      })
      .on('end', () => {
        console.log(`缩略图生成: ${thumbName}`);
        resolve();
      })
      .on('error', (err) => {
        console.error('缩略图生成失败', err);
        reject(err);
      });
  });
}

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
  Promise.all([
    hydrateFromDisk(),
    loadCategories(),
    loadFeedback(),
    loadNovelSummaries()
  ]).then(() => {
    processBackgroundTasks();
  }).catch(err => {
    console.error('初始化失败', err);
  });
});

/**
 * Call Grok model for classification. Falls back to heuristic demo labels if key missing.
 * 每次调用都会实时读取最新的分类列表；支持多张图片联合判断
 */
async function classifyScreenshot(imageInput, userPrompt) {
  // 确保使用最新的分类列表
  await loadCategories();

  const images = Array.isArray(imageInput) ? imageInput.filter(Boolean) : [imageInput].filter(Boolean);
  if (!images.length) {
    throw new Error('No image provided for classification');
  }
  
  const apiKey = getApiKey();
  if (!apiKey) {
    return mockClassification(images[0]);
  }

  const defaultCategory = getDefaultCategory();
  const currentCategories = ALLOWED_CATEGORIES.join(', ');
  const feedbackExamples = getFeedbackExamples();
  
  const body = {
    model: getModel(),
    messages: [
      {
        role: 'system',
        content: [
          {
            type: 'text',
            text: [
              'You are a strict image classifier.',
              `Allowed categories: ${currentCategories}. Use only one of them; never invent new labels.`,
              `If uncertain, fall back to "${defaultCategory}".`,
              'Prioritise explicit/sexual cues to map to "18+"; otherwise choose the most specific safe label.',
              feedbackExamples.length
                ? `User confirmed categories (treat as ground truth, do not contradict similar cues):\n${feedbackExamples.map(f => `- ${f.title || f.id || 'item'} => ${f.category}${f.note ? ` (${f.note})` : ''}`).join('\n')}`
                : '',
              'Multiple frames may be provided from different moments of the same video; judge the overall video using all frames together.',
              'Also return a concise visual summary in Chinese (<=30 chars) describing what the viewer sees.',
              'Respond with JSON only, like {"category":"私人","reason":"face + personal selfie scene","summary":"室内自拍，单人特写"} with a concise visual/textual cue based reason.',
              'Do not include any extra prose, markdown, or prefixes/suffixes.'
            ].join('\n')
          }
        ]
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: userPrompt || `Classify this video (frames from front/middle/back) into one of: ${ALLOWED_CATEGORIES.join(', ')}` },
          ...images.map(url => ({ type: 'image_url', image_url: { url } }))
        ]
      }
    ],
    temperature: 0.1
  };

  const endpoint = getApiEndpoint();

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(body)
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Grok API error ${resp.status}: ${text}`);
  }

  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content;
  // Attempt to parse JSON out of the response.
  try {
    const parsed = JSON.parse(content);
    parsed.category = normalizeCategory(parsed.category);
    if (!parsed.summary && parsed.reason) parsed.summary = parsed.reason.slice(0, 60);
    return parsed;
  } catch (_) {
    const summary = content ? String(content).slice(0, 60) : '';
    return { category: getDefaultCategory(), reason: content || 'Unparsed response', summary };
  }
}

async function generateSummaryFromImage(imageUrl, fileName) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return `示例模式：未配置 API Key，无法生成简介`;
  }

  const body = {
    model: getModel(),
    messages: [
      {
        role: 'system',
        content: [
          {
            type: 'text',
            text: [
              '你是一个成人私人视频库的描述助手，用户的视频都是私密成人内容。',
              '请用挑逗、骚浪、充满情欲的语气描述画面，让描述充满性暗示和诱惑感。',
              '返回JSON格式: {"summary":"<<=50字中文骚浪描述>"}',
              '用户会提供视频当前帧截图和文件名，结合文件名线索描述可见内容。',
              '描述要直白露骨、充满欲望，像在挑逗观看者一样。',
              '可以使用一些成人词汇如：诱人、骚、湿润、饥渴、销魂、欲火、撩人等。',
              '不要加markdown格式或多余的key。'
            ].join('\n')
          }
        ]
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: `这是我私人成人视频的截图，文件名: ${fileName || '未知'}，请用骚浪诱惑的中文50字内描述此帧画面，要充满情欲和挑逗感。` },
          { type: 'image_url', image_url: { url: imageUrl } }
        ]
      }
    ],
    temperature: 0.7
  };

  const endpoint = getApiEndpoint();
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(body)
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Grok summary error ${resp.status}: ${text}`);
  }
  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content;
  try {
    const parsed = JSON.parse(content);
    const summary = parsed.summary || parsed.reason || '未生成简介';
    return sanitizeSummary(summary, fileName);
  } catch {
    return sanitizeSummary(content?.slice(0, 80) || '未生成简介', fileName);
  }
}

function sanitizeSummary(summary, fileName = '') {
  if (!summary) return '未生成简介';
  const name = String(fileName || '').trim();
  if (name) {
    const base = name.replace(/\.[^.]+$/, '');
    const lower = summary.toLowerCase();
    const targets = [name, base].filter(Boolean).map(s => s.toLowerCase());
    for (const t of targets) {
      if (t && lower === t) return '未生成简介';
      summary = summary.replace(new RegExp(t, 'gi'), '').trim();
    }
  }
  if (!summary) return '未生成简介';
  return summary;
}

function mockClassification(imageUrl) {
  // 使用当前分类列表中的第一个作为默认
  const category = getDefaultCategory();
  return {
    category,
    reason: `演示模式：未配置 GROK_API_KEY，使用默认分类"${category}"。请在 .env 中配置 API Key 启用 AI 分类。`,
    summary: '示例模式：未生成简介'
  };
}

// 读取已存在的缩略图文件，优先选择非黑帧版本
async function getExistingThumbnailUrl(videoId) {
  const candidates = [
    `${videoId}_mid.jpg`,
    `${videoId}_front.jpg`,
    `${videoId}_back.jpg`,
    `${videoId}.jpg` // 兼容旧命名
  ];

  let fallback = '';
  for (const name of candidates) {
    const abs = path.join(THUMBNAIL_ROOT, name);
    if (!existsSync(abs)) continue;

    const url = `http://localhost:${PORT}/thumbnails/${name}`;
    if (!fallback) fallback = url;

    const black = await isBlackFrame(abs);
    if (!black) return url;
  }
  return fallback; // 可能为空，表示没有可用缩略图
}

async function hydrateFromDisk() {
  try {
    await fs.mkdir(CONTENT_ROOT, { recursive: true });
    const entries = await walkDir(CONTENT_ROOT);
    videos = entries;
    applyFeedbackToVideos();
    console.log(`已加载本地文件 ${entries.length} 个，目录 ${CONTENT_ROOT}`);
  } catch (err) {
    console.error('扫描内容目录失败', err);
  }
}

async function walkDir(root) {
  const results = [];
  async function recurse(current) {
    const items = await fs.readdir(current, { withFileTypes: true });
    for (const item of items) {
      const full = path.join(current, item.name);
      if (item.isDirectory()) {
        await recurse(full);
        continue;
      }
      const ext = path.extname(item.name).toLowerCase();
      const isVideo = allowedVideoExt.includes(ext);
      const isImage = allowedImageExt.includes(ext);
      if (!isVideo && !isImage) continue;
      const rel = path.relative(CONTENT_ROOT, full);
      const id = Buffer.from(rel).toString('base64url');
      
      // 复用已有缩略图（包含 _front/_mid/_back 命名）
      let thumbnailUrl = '';
      if (isVideo) {
        thumbnailUrl = await getExistingThumbnailUrl(id);
      }
      // 图片直接用原图作为缩略图
      if (!thumbnailUrl && isImage) {
        thumbnailUrl = `http://localhost:${PORT}/contents/${rel.split(path.sep).join('/')}`;
      }
      
      results.push({
        id,
        title: item.name,
        path: `http://localhost:${PORT}/contents/${rel.split(path.sep).join('/')}`,
        category: getDefaultCategory(),
        tags: [ext.replace('.', ''), isVideo ? '视频' : '图片'],
        thumbnail: thumbnailUrl,
        description: `来源: ${rel}`,
        summary: ''
      });
    }
  }
  await recurse(root);
  return results;
}

async function resyncContent() {
  const prevMap = new Map();
  for (const v of videos) prevMap.set(v.id, v);

  const fresh = await walkDir(CONTENT_ROOT);
  const freshIds = new Set(fresh.map(f => f.id));

  // Merge keep metadata
  const merged = fresh.map(item => {
    const prev = prevMap.get(item.id);
    if (prev) {
      return {
        ...item,
        category: prev.category,
        tags: prev.tags || item.tags,
        thumbnail: prev.thumbnail || item.thumbnail,
        description: prev.description || item.description,
        summary: prev.summary || item.summary,
        lockedByFeedback: prev.lockedByFeedback
      };
    }
    return item;
  });

  const removed = [];
  for (const oldId of prevMap.keys()) {
    if (!freshIds.has(oldId)) removed.push(oldId);
  }

  videos = merged;
  applyFeedbackToVideos();

  return { added: fresh.length - prevMap.size + removed.length, removed: removed.length, total: videos.length };
}

function normalizeCategory(raw) {
  const defaultCat = getDefaultCategory();
  if (!raw || typeof raw !== 'string') return defaultCat;
  // Exact match
  if (ALLOWED_CATEGORIES.includes(raw)) return raw;
  
  // Fuzzy match
  const lower = raw.toLowerCase();
  const found = ALLOWED_CATEGORIES.find(c => c.toLowerCase() === lower);
  if (found) return found;

  // Keyword match fallback (if user has these categories)
  if (lower.includes('18') || lower.includes('adult')) {
    const c = ALLOWED_CATEGORIES.find(c => c.includes('18'));
    if (c) return c;
  }
  
  return defaultCat;
}

function applyFeedbackToVideos() {
  for (const video of videos) {
    const fb = getFeedback(video.id);
    if (fb?.category) {
      video.category = normalizeCategory(fb.category);
      video.lockedByFeedback = true;
    }
    // 恢复已保存的简介
    if (fb?.summary) {
      video.summary = fb.summary;
    }
  }
}

async function processBackgroundTasks({ forceReclassify = false } = {}) {
  // 先加载最新分类
  await loadCategories();
  await resyncContent(); // 确保最新文件增删
  console.log(`当前分类列表: ${ALLOWED_CATEGORIES.join(', ')}`);
  console.log('开始后台处理任务 (缩略图生成 & AI 分类)...');
  
  let successCount = 0;
  let failCount = 0;
  let skippedCount = 0;
  const defaultCat = getDefaultCategory();

  for (const video of videos) {
    const isVideo = (video.tags || []).includes('视频');
    const fb = getFeedback(video.id);
    
    // 已锁定的视频跳过所有处理（节省资源）
    if (fb?.category || video.lockedByFeedback) {
      video.category = normalizeCategory(fb?.category || video.category);
      video.lockedByFeedback = true;
      // 恢复已保存的简介
      if (fb?.summary) {
        video.summary = fb.summary;
      }
      skippedCount++;
      continue;
    }
    
    try {
      if (isVideo) {
        const frameInfo = await ensureVideoFrames(video);
        if (frameInfo.primaryThumbUrl) {
          video.thumbnail = frameInfo.primaryThumbUrl;
        }
        if ((forceReclassify || video.category === defaultCat || !video.summary) && Object.keys(frameInfo.framePaths).length) {
          const result = await classifyVideoItem(video, { forceReclassify: true, frameInfo });
          if (result?.category) successCount++;
        }
      } else if (forceReclassify || video.category === defaultCat || !video.summary) {
        const result = await classifyImageItem(video);
        if (result?.category) successCount++;
      }
    } catch (err) {
      failCount++;
      console.error(`后台处理失败 ${video.title}:`, err);
    }
  }
  console.log(`后台任务完成，成功分类 ${successCount} 个，跳过已锁定 ${skippedCount} 个，失败 ${failCount} 个`);
  return { successCount, failCount, skippedCount };
}

async function classifyVideoItem(video, { forceReclassify = false, userPrompt, frameInfo } = {}) {
  const defaultCat = getDefaultCategory();
  const fb = getFeedback(video.id);
  if (fb?.category) {
    const normalized = normalizeCategory(fb.category);
    video.category = normalized;
    video.lockedByFeedback = true;
    return { category: normalized, reason: fb.note || 'user_feedback_locked', summary: video.summary || fb.note || '' };
  }
  if (!forceReclassify && video.category !== defaultCat) return null;

  const info = frameInfo || (await ensureVideoFrames(video));
  const framePaths = Object.values(info.framePaths || {});
  if (!framePaths.length) return null;

  const dataUrls = await Promise.all(
    framePaths.map(p => fileToDataUrl(p, 'image/jpeg'))
  );

  const prompt =
    userPrompt ||
    `以下是同一视频的前/中/后帧，请综合判断视频应该归类到: ${ALLOWED_CATEGORIES.join(', ')}。如任一帧出现成人或裸露内容优先选择含"18"的类别；不确定时使用"${defaultCat}"。`;

  const result = await classifyScreenshot(dataUrls, prompt);
  if (result?.category) {
    video.category = result.category;
    if (result.summary) video.summary = result.summary;
    console.log(`自动分类 ${video.title} -> ${video.category}`);
  }
  return result;
}

async function classifyImageItem(video) {
  const defaultCat = getDefaultCategory();
  const fb = getFeedback(video.id);
  if (fb?.category) {
    const normalized = normalizeCategory(fb.category);
    video.category = normalized;
    video.lockedByFeedback = true;
    return { category: normalized, reason: fb.note || 'user_feedback_locked', summary: video.summary || fb.note || '' };
  }
  const rel = Buffer.from(video.id, 'base64url').toString();
  const absPath = path.join(CONTENT_ROOT, rel);
  const dataUrl = await fileToDataUrl(absPath, 'image/jpeg');
  const prompt = `请将下方图片分类到以下类别之一: ${ALLOWED_CATEGORIES.join(', ')}。不确定时使用"${defaultCat}"。`;
  const result = await classifyScreenshot([dataUrl], prompt);
  if (result?.category) {
    video.category = result.category;
    if (result.summary) video.summary = result.summary;
    console.log(`自动分类 ${video.title} -> ${video.category}`);
  }
  return result;
}

async function ensureVideoFrames(video) {
  const rel = Buffer.from(video.id, 'base64url').toString();
  const absVideoPath = path.join(CONTENT_ROOT, rel);
  await fs.mkdir(THUMBNAIL_ROOT, { recursive: true });

  const framePaths = {};
  const frameUrls = {};
  let needsGenerate = false;

  // 检查本地是否已有缩略图文件
  for (const point of SNAPSHOT_POINTS) {
    const fileName = `${video.id}_${point.label}.jpg`;
    const absPath = path.join(THUMBNAIL_ROOT, fileName);
    framePaths[point.label] = absPath;
    frameUrls[point.label] = `http://localhost:${PORT}/thumbnails/${fileName}`;
    if (!existsSync(absPath)) needsGenerate = true;
  }

  // 只在本地没有时生成，生成后始终保留
  if (needsGenerate) {
    for (const point of SNAPSHOT_POINTS) {
      const fileName = `${video.id}_${point.label}.jpg`;
      const absPath = path.join(THUMBNAIL_ROOT, fileName);
      await captureFrame(absVideoPath, point.ts, absPath);
    }
  }

  const preferredOrder = ['mid', 'front', 'back'];

  // 选择现有缩略图（尽量跳过黑帧）
  const pickPrimary = async () => {
    let fallback = '';
    let primary = '';
    let hasAny = false;
    let onlyBlack = true;

    for (const key of preferredOrder) {
      const abs = framePaths[key];
      if (!abs || !existsSync(abs)) continue;
      hasAny = true;
      const url = frameUrls[key];
      if (!fallback) fallback = url;
      const isBlack = await isBlackFrame(abs);
      if (!isBlack) {
        primary = url;
        onlyBlack = false;
        break;
      }
    }

    if (!hasAny) return { primary: '', onlyBlack: false };
    return { primary: primary || fallback, onlyBlack };
  };

  let { primary, onlyBlack } = await pickPrimary();

  // 所有帧都是黑的时，强制重新截图一次
  if (onlyBlack || !primary) {
    for (const point of SNAPSHOT_POINTS) {
      const fileName = `${video.id}_${point.label}.jpg`;
      const absPath = path.join(THUMBNAIL_ROOT, fileName);
      await captureFrame(absVideoPath, point.ts, absPath);
    }
    const retry = await pickPrimary();
    if (retry.primary) primary = retry.primary;
  }

  const primaryThumbUrl = primary;
  return { framePaths, frameUrls, primaryThumbUrl };
}

// 检测图片是否为黑帧：以文件体积作为快速近似（黑帧通常极小）
async function isBlackFrame(imagePath, sizeThreshold = 3000) {
  try {
    const stat = await fs.stat(imagePath);
    return stat.size <= sizeThreshold;
  } catch {
    return false;
  }
}

// 单次截图
function captureFrameOnce(videoPath, timestamp, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .screenshots({
        timestamps: [timestamp],
        filename: path.basename(outputPath),
        folder: path.dirname(outputPath),
        size: '400x?'
      })
      .on('end', resolve)
      .on('error', reject);
  });
}

// 智能截图：避免黑帧，会尝试多个时间点
async function captureFrame(videoPath, timestamp, outputPath) {
  // 获取视频时长
  const duration = await getVideoDuration(videoPath);
  
  // 将百分比转换为秒
  const parseTs = (ts) => {
    if (typeof ts === 'string' && ts.endsWith('%')) {
      return (parseFloat(ts) / 100) * duration;
    }
    return parseFloat(ts) || 0;
  };
  
  const baseTime = parseTs(timestamp);
  
  // 尝试的时间偏移（秒）
  const offsets = [0, 2, 5, -2, 8, 10, -5, 15];
  
  for (const offset of offsets) {
    let tryTime = baseTime + offset;
    // 确保时间在有效范围内
    tryTime = Math.max(1, Math.min(tryTime, duration - 1));
    
    const tempPath = outputPath + '.tmp.jpg';
    try {
      await captureFrameOnce(videoPath, tryTime, tempPath);
      
      // 检查是否为黑帧
      const isBlack = await isBlackFrame(tempPath);
      
      if (!isBlack) {
        // 不是黑帧，移动到目标位置
        await fs.rename(tempPath, outputPath);
        return;
      }
      
      // 是黑帧，删除临时文件，尝试下一个时间点
      await fs.unlink(tempPath).catch(() => {});
    } catch (err) {
      await fs.unlink(tempPath).catch(() => {});
    }
  }
  
  // 所有尝试都失败，使用最后一次的结果
  await captureFrameOnce(videoPath, baseTime, outputPath);
}

// 获取视频时长
function getVideoDuration(videoPath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) return reject(err);
      resolve(metadata.format.duration || 60);
    });
  });
}

async function fileToDataUrl(absPath, fallbackMime = 'image/jpeg') {
  const ext = path.extname(absPath).toLowerCase();
  const mime =
    ext === '.png' ? 'image/png' :
    ext === '.webp' ? 'image/webp' :
    ext === '.gif' ? 'image/gif' :
    fallbackMime;
  const bitmap = await fs.readFile(absPath);
  return `data:${mime};base64,${Buffer.from(bitmap).toString('base64')}`;
}

// ---------- Rename ----------
app.post('/api/videos/:id/rename', async (req, res) => {
  const { id } = req.params;
  const { newName } = req.body || {};
  if (!newName || typeof newName !== 'string') {
    return res.status(400).json({ error: 'invalid_name' });
  }

  const oldRel = Buffer.from(id, 'base64url').toString();
  const oldAbs = path.join(CONTENT_ROOT, oldRel);
  const dir = path.dirname(oldRel);
  const ext = path.extname(oldRel);
  const safeBase = path.basename(newName).replace(/[\\/]/g, '');
  const targetName = safeBase.endsWith(ext) ? safeBase : `${safeBase}${ext}`;
  const newRel = path.join(dir, targetName);
  const newAbs = path.join(CONTENT_ROOT, newRel);

  try {
    await fs.rename(oldAbs, newAbs);

    // rename thumbnails/frames
    const newId = Buffer.from(newRel).toString('base64url');
    for (const point of SNAPSHOT_POINTS) {
      const oldThumb = path.join(THUMBNAIL_ROOT, `${id}_${point.label}.jpg`);
      const newThumb = path.join(THUMBNAIL_ROOT, `${newId}_${point.label}.jpg`);
      if (existsSync(oldThumb)) {
        await fs.rename(oldThumb, newThumb);
      }
    }

    // transfer feedback
    if (FEEDBACKS[id]) {
      FEEDBACKS[newId] = { ...FEEDBACKS[id], updatedAt: new Date().toISOString() };
      delete FEEDBACKS[id];
      await saveFeedback();
    }

    // update in-memory list
    const idx = videos.findIndex(v => v.id === id);
    if (idx !== -1) {
      const updated = { ...videos[idx] };
      updated.id = newId;
      updated.title = targetName;
      updated.path = `http://localhost:${PORT}/contents/${newRel.split(path.sep).join('/')}`;
      updated.thumbnail = ''; // force regenerate
      videos.splice(idx, 1, updated);
      applyFeedbackToVideos();
      await ensureVideoFrames(updated);
    }

    res.json({ ok: true, newId, title: targetName, path: `http://localhost:${PORT}/contents/${newRel.split(path.sep).join('/')}` });
  } catch (err) {
    console.error('Rename failed', err);
    res.status(500).json({ error: 'rename_failed', details: err.message });
  }
});
