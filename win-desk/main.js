const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { fork, spawn } = require('child_process');
const fs = require('fs');

let mainWindow;
let serverProcess;
const SERVER_PORT = 4000;

// 获取应用根目录（开发模式或打包后）
function getAppPath() {
  if (app.isPackaged) {
    // 打包后：app.asar 所在目录
    return path.dirname(app.getAppPath());
  }
  return __dirname;
}

// 获取资源路径（contents/novel 等外部资源）
function getResourcePath(relativePath) {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, relativePath);
  }
  return path.join(__dirname, relativePath);
}

// 获取后端路径（在 resources 目录中）
function getBackendPath() {
  if (app.isPackaged) {
    // 打包后 backend 在 resources 目录中
    return path.join(process.resourcesPath, 'backend');
  }
  return path.join(__dirname, 'backend');
}

// 启动后端服务器
function startBackendServer() {
  return new Promise((resolve, reject) => {
    const serverDir = getBackendPath();
    const serverPath = path.join(serverDir, 'server.js');
    
    // 检查 server.js 是否存在
    if (!fs.existsSync(serverPath)) {
      // 尝试备用路径
      const altPath = path.join(app.getAppPath(), 'backend', 'server.js');
      if (fs.existsSync(altPath)) {
        console.log('Using alternative path:', altPath);
      } else {
        reject(new Error(`Server file not found: ${serverPath}`));
        return;
      }
    }

    console.log('Starting backend server:', serverPath);
    
    // 设置环境变量
    const serverEnv = {
      ...process.env,
      PORT: String(SERVER_PORT),
      NODE_ENV: 'production',
      CONTENT_ROOT: getResourcePath('contents'),
      NOVEL_ROOT: getResourcePath('novel'),
      ELECTRON_RUN_AS_NODE: '1' // 关键修复：防止递归启动 Electron 应用
    };
    
    // 使用内置 Node.js 运行
    const nodeExecutable = process.execPath;
    
    serverProcess = spawn(nodeExecutable, [serverPath], {
      cwd: serverDir,
      env: serverEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false
    });

    let startupTimeout;
    let serverStarted = false;
    
    serverProcess.stdout.on('data', (data) => {
      const output = data.toString();
      console.log('[Backend]:', output);
      
      // 检测服务器启动成功
      if (!serverStarted && (output.includes('Server running') || output.includes(`port ${SERVER_PORT}`) || output.includes('running on'))) {
        serverStarted = true;
        clearTimeout(startupTimeout);
        resolve();
      }
    });

    serverProcess.stderr.on('data', (data) => {
      console.error('[Backend Error]:', data.toString());
    });

    serverProcess.on('error', (error) => {
      console.error('后端进程错误:', error);
      if (!serverStarted) {
        reject(error);
      }
    });

    serverProcess.on('exit', (code) => {
      console.log(`后端进程退出，代码: ${code}`);
      if (!serverStarted && code !== 0 && code !== null) {
        reject(new Error(`后端服务器异常退出，代码: ${code}`));
      }
    });

    // 设置启动超时
    startupTimeout = setTimeout(() => {
      if (!serverStarted) {
        console.log('等待服务器启动超时，尝试继续...');
        serverStarted = true;
        resolve(); // 即使超时也尝试继续
      }
    }, 8000);
  });
}

// 创建主窗口
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    show: false,
    backgroundColor: '#1a1a1a'
  });

  // 等待窗口准备好再显示
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // 加载前端页面
  const frontendPath = path.join(__dirname, 'frontend', 'index.html');
  mainWindow.loadFile(frontendPath);

  // 开发模式下打开开发者工具
  if (!app.isPackaged) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// 停止后端服务器
function stopBackendServer() {
  if (serverProcess) {
    console.log('停止后端服务器...');
    serverProcess.kill();
    serverProcess = null;
  }
}

// 应用启动
app.whenReady().then(async () => {
  try {
    // 先启动后端服务器
    await startBackendServer();
    console.log('后端服务器启动成功');
    
    // 再创建窗口
    createWindow();
  } catch (error) {
    console.error('启动失败:', error);
    dialog.showErrorBox('启动错误', `无法启动应用: ${error.message}`);
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// 应用退出
app.on('window-all-closed', () => {
  stopBackendServer();
  app.quit();
});

app.on('quit', () => {
  stopBackendServer();
});

// IPC 通信处理
ipcMain.handle('get-api-base', () => {
  return `http://localhost:${SERVER_PORT}/api`;
});

ipcMain.handle('select-directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  return result.filePaths[0] || null;
});

ipcMain.handle('select-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile']
  });
  return result.filePaths[0] || null;
});

// 处理未捕获的异常
process.on('uncaughtException', (error) => {
  console.error('未捕获的异常:', error);
});

process.on('unhandledRejection', (error) => {
  console.error('未处理的 Promise 拒绝:', error);
});
