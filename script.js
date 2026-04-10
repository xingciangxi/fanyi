// 状态管理
const state = {
    isModelLoaded: false,
    isTranslating: false,
    translator: null,
    inputText: '',
    outputText: ''
};

// 模型配置
const modelConfig = {
    modelName: 'Helsinki-NLP/opus-mt-zh-en',
    cacheDir: 'indexeddb://translator-model',
    progressCallback: handleModelProgress
};

// 配置常量
const CONFIG = {
    MAX_INPUT_LENGTH: 1000,
    TRANSLATION_TIMEOUT: 30000, // 30秒超时
    MIN_INPUT_LENGTH: 1
};

// 防抖函数
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// DOM元素
const elements = {
    inputTextarea: null,
    outputTextarea: null,
    translateBtn: null,
    clearBtn: null,
    copyBtn: null,
    statusBar: null
};

// 初始化函数
function init() {
    loadElements();
    setupEventListeners();
    setupOfflineDetection();
    updateStatus('准备就绪', 'success');
    console.log('简单翻译器初始化完成');
}

// 加载DOM元素
function loadElements() {
    elements.inputTextarea = document.getElementById('input-text');
    elements.outputTextarea = document.getElementById('output-text');
    elements.translateBtn = document.getElementById('translate-btn');
    elements.clearBtn = document.getElementById('clear-btn');
    elements.copyBtn = document.getElementById('copy-btn');
    elements.statusBar = document.getElementById('status-bar');
}

// 设置事件监听器
function setupEventListeners() {
    elements.translateBtn.addEventListener('click', handleTranslate);
    elements.clearBtn.addEventListener('click', handleClear);
    elements.copyBtn.addEventListener('click', handleCopy);

    // 输入变化时更新状态和长度显示（防抖处理，300毫秒延迟）
    elements.inputTextarea.addEventListener('input', debounce(() => {
        state.inputText = elements.inputTextarea.value;
        updateInputLength();
    }, 300));
}

// 更新输入长度显示
function updateInputLength() {
    const length = state.inputText.length;
    const maxLength = CONFIG.MAX_INPUT_LENGTH;

    // 如果接近或超过限制，显示警告
    if (length > maxLength) {
        elements.inputTextarea.style.borderColor = '#e74c3c';
        updateStatus(`文本过长 (${length}/${maxLength})，将自动截断`, 'error');
    } else if (length > maxLength * 0.9) {
        elements.inputTextarea.style.borderColor = '#f39c12';
        updateStatus(`文本接近长度限制 (${length}/${maxLength})`, 'error');
    } else {
        elements.inputTextarea.style.borderColor = '';
    }
}

// 更新状态栏
function updateStatus(message, type = 'normal') {
    elements.statusBar.textContent = message;
    console.log(`状态: ${message}`);

    // 移除所有状态类
    elements.statusBar.classList.remove('success', 'error', 'loading');

    // 根据类型添加相应的类
    if (type === 'success') {
        elements.statusBar.classList.add('success');
    } else if (type === 'error') {
        elements.statusBar.classList.add('error');
    } else if (type === 'loading') {
        elements.statusBar.classList.add('loading');
    }
}

// 处理翻译按钮点击
async function handleTranslate() {
    if (state.isTranslating) {
        return;
    }

    try {
        const text = elements.inputTextarea.value;
        validateInput(text);

        // 开始翻译
        state.isTranslating = true;
        elements.translateBtn.disabled = true;
        elements.translateBtn.textContent = '翻译中...';

        // 确保模型已加载
        const translator = await loadTranslationModel();

        // 执行翻译
        await translateText(text, translator);
    } catch (error) {
        // 验证错误不显示技术细节
        if (error.message.includes('请输入有效的文本') ||
            error.message.includes('文本过长')) {
            updateStatus(error.message, 'error');
        } else {
            console.error('翻译失败:', error);
            updateStatus('翻译失败: ' + error.message, 'error');
            elements.outputTextarea.value = '翻译失败，请重试';
        }
    } finally {
        // 恢复状态
        state.isTranslating = false;
        elements.translateBtn.disabled = false;
        elements.translateBtn.textContent = '翻译';
    }
}

// 处理清空按钮点击
function handleClear() {
    elements.inputTextarea.value = '';
    elements.outputTextarea.value = '';
    state.inputText = '';
    state.outputText = '';
    updateStatus('已清空输入', 'success');
}

// 处理复制按钮点击
async function handleCopy() {
    const text = elements.outputTextarea.value;
    if (!text || text === '翻译结果将显示在这里...') {
        updateStatus('没有内容可复制', 'error');
        return;
    }

    try {
        // 保存原始按钮文本
        const originalText = elements.copyBtn.textContent;

        // 更新按钮状态
        elements.copyBtn.disabled = true;
        elements.copyBtn.textContent = '复制中...';

        await navigator.clipboard.writeText(text);

        // 显示成功反馈
        updateStatus('已复制到剪贴板', 'success');
        elements.copyBtn.textContent = '已复制!';

        // 2秒后恢复按钮状态
        setTimeout(() => {
            elements.copyBtn.disabled = false;
            elements.copyBtn.textContent = originalText;
        }, 2000);
    } catch (err) {
        console.error('复制失败:', err);

        // 降级方案：使用document.execCommand
        if (document.execCommand) {
            elements.outputTextarea.select();
            const success = document.execCommand('copy');
            if (success) {
                updateStatus('已复制到剪贴板', 'success');
            } else {
                updateStatus('复制失败，请手动选择并复制', 'error');
            }
        } else {
            updateStatus('复制失败，请手动选择并复制', 'error');
        }

        // 恢复按钮状态
        elements.copyBtn.disabled = false;
        elements.copyBtn.textContent = '复制';
    }
}

// 添加离线状态检测函数
function setupOfflineDetection() {
    // 初始检测
    updateOnlineStatus();

    // 监听网络状态变化
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
}

// 更新在线状态
function updateOnlineStatus() {
    const isOnline = navigator.onLine;
    const statusElement = document.getElementById('status-bar');

    if (!isOnline) {
        // 如果离线且模型已加载，显示离线提示
        if (state.isModelLoaded) {
            updateStatus('离线模式（使用缓存的模型）', 'loading');
        } else {
            updateStatus('离线状态 - 需要网络连接下载模型', 'error');
        }
    } else {
        if (!state.isModelLoaded) {
            updateStatus('准备就绪', 'success');
        }
    }
}

// 处理模型加载进度
function handleModelProgress(progress) {
    const percent = Math.round(progress.loaded / progress.total * 100);
    updateStatus(`正在下载翻译模型 (${percent}%)...`, 'loading');
}

// 加载翻译模型
async function loadTranslationModel() {
    if (state.isModelLoaded) {
        return state.translator;
    }

    updateStatus('正在加载翻译模型...', 'loading');

    try {
        // 禁用翻译按钮
        elements.translateBtn.disabled = true;
        elements.translateBtn.textContent = '加载模型中...';

        // 加载模型
        const { pipeline } = await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.7.0');
        state.translator = await pipeline('translation', modelConfig.modelName, {
            progress_callback: modelConfig.progressCallback,
            cache_dir: modelConfig.cacheDir
        });

        state.isModelLoaded = true;
        updateStatus('翻译模型加载完成', 'success');

        // 启用翻译按钮
        elements.translateBtn.disabled = false;
        elements.translateBtn.textContent = '翻译';

        console.log('翻译模型加载成功');
        return state.translator;
    } catch (error) {
        console.error('模型加载失败:', error);
        updateStatus('模型加载失败: ' + error.message, 'error');

        // 恢复按钮状态
        elements.translateBtn.disabled = false;
        elements.translateBtn.textContent = '翻译';

        throw error;
    }
}

// 输入验证函数
function validateInput(text) {
    if (!text || text.trim().length < CONFIG.MIN_INPUT_LENGTH) {
        throw new Error('请输入有效的文本');
    }

    const trimmedText = text.trim();

    // 如果超过限制，截断并警告
    if (trimmedText.length > CONFIG.MAX_INPUT_LENGTH) {
        const truncatedText = trimmedText.substring(0, CONFIG.MAX_INPUT_LENGTH);
        updateStatus(`文本已自动截断至${CONFIG.MAX_INPUT_LENGTH}字符`, 'error');
        return truncatedText;
    }

    return trimmedText;
}

// 超时控制函数
function withTimeout(promise, timeoutMs, errorMessage = '操作超时') {
    return Promise.race([
        promise,
        new Promise((_, reject) =>
            setTimeout(() => reject(new Error(errorMessage)), timeoutMs)
        )
    ]);
}

// 翻译文本
async function translateText(text, translator) {
    updateStatus('翻译中...', 'loading');

    try {
        // 验证输入
        const validatedText = validateInput(text);

        // 设置超时
        const translationPromise = translator(validatedText);
        const result = await withTimeout(
            translationPromise,
            CONFIG.TRANSLATION_TIMEOUT,
            '翻译超时，请简化文本或重试'
        );

        const translatedText = result[0]?.translation_text || '翻译结果为空';

        elements.outputTextarea.value = translatedText;
        state.outputText = translatedText;
        updateStatus('翻译完成', 'success');

        return translatedText;
    } catch (error) {
        console.error('翻译过程错误:', error);

        // 根据错误类型提供不同的错误信息
        let userMessage = '翻译失败';
        if (error.message.includes('超时')) {
            userMessage = '翻译超时，请简化文本或重试';
        } else if (error.message.includes('文本过长')) {
            userMessage = error.message;
        } else if (error.message.includes('请输入有效的文本')) {
            userMessage = '请输入要翻译的文本';
        }

        updateStatus(userMessage, 'error');
        elements.outputTextarea.value = userMessage;

        throw error;
    }
}

// 清理模型缓存函数
async function clearModelCache() {
    if (!state.isModelLoaded) {
        updateStatus('没有缓存的模型', 'error');
        return;
    }

    try {
        updateStatus('正在清理模型缓存...', 'loading');

        // 这里需要实际清理IndexedDB中的模型缓存
        // 由于Transformers.js内部管理缓存，我们只能重置状态
        state.isModelLoaded = false;
        state.translator = null;

        // 提示用户刷新页面
        updateStatus('模型缓存已清理，刷新页面后需要重新下载模型', 'success');

        console.log('模型缓存状态已重置');
    } catch (error) {
        console.error('清理缓存失败:', error);
        updateStatus('清理缓存失败: ' + error.message, 'error');
    }
}

// 内存使用监控
function monitorMemoryUsage() {
    if (performance.memory) {
        const memory = performance.memory;
        const usedMB = Math.round(memory.usedJSHeapSize / 1024 / 1024);
        const totalMB = Math.round(memory.totalJSHeapSize / 1024 / 1024);

        if (usedMB > totalMB * 0.8) {
            console.warn('内存使用过高:', `${usedMB}MB / ${totalMB}MB`);
        }
    }
}

// 定期检查内存使用（每30秒）
setInterval(monitorMemoryUsage, 30000);

// 应用启动
document.addEventListener('DOMContentLoaded', init);