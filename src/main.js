import StreamingAvatar, { AvatarQuality, StreamingEvents } from "@heygen/streaming-avatar";
import { AudioRecorder } from "./audio-handler";
import { assistantInstance, initializeAssistant } from './openai-assistant-instance';
import { listenerInstance, initializeListener } from './openai-listener-instance';
import { triggerFragrance } from './noar-api';
// Constantes e Variáveis de Estado
const videoElement = document.getElementById("avatarVideo");
const toggleButton = document.getElementById("toggleSession");
toggleButton.classList.add("start"); // estado inicial verde
const sessionIcon = document.getElementById("sessionIcon");
const loader = document.getElementById("loader");
const optionsDiv = document.querySelector(".options");
let avatar = null;
let sessionData = null;
let audioRecorder = null;
let messageParagraph = null;
let questionBuffer = '';
let responseText = null;
let debounceTimer = null;
let sessionActive = false;
// Nova variável para armazenar as alternativas atuais
let currentAlternatives = '';
// Utilitários
export async function sendToOpenAiAssistant(prompt) {
    try {
        const response = await assistantInstance.getResponse(prompt);
        return response || null;
    }
    catch (error) {
        console.error("Erro ao perguntar ao assistente:", error);
        return null;
    }
}
export async function sendToListener(userChoice) {
    console.log("Função sendToListener chamada");
    console.log("User choice enviada ao listener:", userChoice);
    try {
        const response = await listenerInstance.getResponse(userChoice);
        if (response) {
            const code = parseInt(response.trim(), 10);
            return isNaN(code) ? 0 : code;
        }
        return 0;
    }
    catch (error) {
        console.error("Erro ao perguntar ao listener:", error);
        return 0;
    }
}
async function speakText(text) {
    if (avatar && typeof avatar.speak === "function" && text) {
        try {
            await avatar.speak({ text });
        }
        catch (err) {
            console.error("Erro ao falar texto:", err);
        }
    }
}
async function initVoiceChatOnce() {
    if (audioRecorder)
        return; // já iniciado
    console.log("Inicializando chat de voz...");
    audioRecorder = new AudioRecorder((text) => speakText(text));
    await audioRecorder.startRecording(); // inicia a captura do microfone
    console.log("Chat de voz pronto para qualquer sessão.");
}
function showCurrentQuestion() {
    if (!optionsDiv)
        return;
    const formattedResponse = (responseText || '').replace(/\n/g, '<br>');
    optionsDiv.innerHTML = formattedResponse;
    optionsDiv.classList.toggle('show', !!responseText);
    optionsDiv.classList.toggle('hidden', !responseText);
    // Armazena as alternativas para uso posterior
    if (responseText) {
        currentAlternatives = responseText;
    }
}
/**
 * Captura e processa a fala do usuário.
 * Envia o texto diretamente para o listener.
 */
async function handleUserSpeech(userText) {
    console.log("[User Speech]", userText);
    // Envia diretamente a escolha ao listener
    const fragranceCode = await sendToListener(userText);
    console.log("[Listener] Código retornado:", fragranceCode);
    // Se retornou um código válido (1–20), agenda o disparo da fragrância
    if (fragranceCode >= 1 && fragranceCode <= 3) {
        console.log(`[Noar] Fragrância ${fragranceCode} identificada. Aguardando 1s antes de disparar...`);
        console.log("[Noar] Disparando fragrância agora...");
        const success = await triggerFragrance(fragranceCode);
        if (success) {
            console.log("[Noar] Fragrância disparada com sucesso!");
        }
        else {
            console.error("[Noar] Falha ao disparar fragrância");
        }
    }
    else if (fragranceCode === 0) {
        console.log("[Listener] Nenhuma fragrância correspondente detectada.");
    }
}
function clearAllMessages() {
    messageParagraph?.remove();
    if (!optionsDiv)
        return;
    optionsDiv.innerHTML = '';
    optionsDiv.classList.add('hidden');
    responseText = '';
    currentAlternatives = ''; // Limpa as alternativas armazenadas
}
function resetQuestionBuffer() {
    questionBuffer = '';
}
// --- Ajustes importantes para evitar o vídeo preso no primeiro frame ---
// Principais pontos mudados:
// 1) Tratamento robusto do payload da event.detail (pode vir como MediaStream ou objeto com mediaStream/stream).
// 2) Aguarda tracks existirem antes de chamar play (evita "first frame frozen").
// 3) Usa playsInline/autoplay/muted antes de atribuir srcObject para contornar políticas de autoplay do browser.
// 4) Fallbacks e logs para identificar o formato do stream enviado pelo SDK.
function extractMediaStream(payload) {
    if (!payload)
        return null;
    // Se já for um MediaStream
    if (payload instanceof MediaStream)
        return payload;
    // Vários SDKs/envelopes possíveis
    if (payload.mediaStream instanceof MediaStream)
        return payload.mediaStream;
    if (payload.stream instanceof MediaStream)
        return payload.stream;
    if (payload.data instanceof MediaStream)
        return payload.data;
    // Às vezes o detalhe vem como { tracks: [...] } mas não é MediaStream
    try {
        // tenta acessar propriedades estilo WebRTC
        if (typeof payload.getTracks === 'function')
            return payload;
    }
    catch (e) {
        // noop
    }
    return null;
}
function waitForTracks(stream, timeout = 3000) {
    return new Promise((resolve) => {
        if (stream.getTracks().length > 0 && stream.active)
            return resolve(true);
        const checkInterval = 150;
        let waited = 0;
        const id = setInterval(() => {
            if (stream.getTracks().length > 0 && stream.active) {
                clearInterval(id);
                resolve(true);
            }
            waited += checkInterval;
            if (waited >= timeout) {
                clearInterval(id);
                resolve(false);
            }
        }, checkInterval);
    });
}
function attachStreamToVideo(stream) {
    if (!videoElement) {
        console.error('Elemento de vídeo não encontrado');
        return;
    }
    // prepare elemento para autoplay (mudo antes de dar play)
    videoElement.muted = true;
    videoElement.playsInline = true;
    videoElement.autoplay = true;
    videoElement.srcObject = null; // garante estado limpo
    videoElement.removeAttribute('poster');
    // Atribui o stream
    try {
        videoElement.srcObject = stream;
    }
    catch (e) {
        console.warn('Falha ao atribuir srcObject diretamente, tentando URL.createObjectURL fallback', e);
        try {
            // @ts-ignore
            videoElement.src = URL.createObjectURL(stream);
        }
        catch (err) {
            console.error('Fallback também falhou', err);
        }
    }
    // play quando estiver pronto
    const tryPlay = async () => {
        try {
            await videoElement.play();
            // Desmuta só depois de começar a tocar para passar políticas de autoplay
            videoElement.muted = false;
            console.log('Vídeo reproduzindo.');
        }
        catch (err) {
            console.error('Erro ao reproduzir vídeo:', err);
            // mantém mudo — pássivel que navegador bloqueie autoplay se não estiver muted
        }
    };
    // preferimos canplay por ser mais robusto que loadedmetadata
    const onCanPlay = () => {
        tryPlay();
        videoElement.removeEventListener('canplay', onCanPlay);
    };
    videoElement.addEventListener('canplay', onCanPlay);
}
// Eventos e Handlers
async function handleAvatarMessage(event) {
    const msg = event.detail?.message;
    if (!msg)
        return;
    questionBuffer += msg;
    // Limpa o timer anterior, se existir
    if (debounceTimer)
        clearTimeout(debounceTimer);
    // Define um novo timer de 1s: se não chegar nova mensagem, envia ao assistente
    debounceTimer = setTimeout(async () => {
        const bufferToSend = questionBuffer.trim();
        console.log("Diálogo finalizado, enviando ao assistente:", bufferToSend);
        if (bufferToSend) {
            responseText = await sendToOpenAiAssistant(bufferToSend);
            if (responseText && typeof responseText === 'string') {
                console.log("Resposta do assistente:", responseText);
            }
        }
        questionBuffer = '';
        debounceTimer = null;
    }, 1000); // 1 segundo sem novas mensagens
}
function handleStreamReady(event) {
    if (!event?.detail || !videoElement) {
        console.error("Stream is not available or videoElement is undefined");
        return;
    }
    videoElement.srcObject = event.detail;
    videoElement.muted = true;
    videoElement.onloadedmetadata = async () => {
        try {
            await videoElement.play();
            // Não chama startVoiceChat() aqui
        }
        catch (err) {
            console.error("Erro ao iniciar vídeo:", err);
        }
        finally {
            videoElement.muted = false;
        }
    };
}
function handleStreamDisconnected() {
    videoElement.pause();
    try {
        videoElement.srcObject = null;
    }
    catch (e) { /* noop */ }
    videoElement.removeAttribute('src');
    // volta para estado inicial (start)
    toggleButton.classList.remove("end");
    toggleButton.classList.add("start");
    toggleButton.disabled = false;
    sessionIcon.style.transform = "rotate(0deg)";
    sessionActive = false; // garante que o toggle saiba que não há sessão
}
// Sessão do Avatar
async function fetchAccessToken() {
    const apiKey = import.meta.env.VITE_HEYGEN_API_KEY;
    const response = await fetch("https://api.heygen.com/v1/streaming.create_token", {
        method: "POST",
        headers: { "x-api-key": apiKey }
    });
    if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Erro ao obter token: ${response.status} - ${errorBody}`);
    }
    const { data } = await response.json();
    return data.token;
}
async function initializeAvatarSession() {
    toggleButton.disabled = true; // Desabilita enquanto inicia
    loader.style.display = "block";
    // Inicializa ambos os assistentes
    await initializeAssistant();
    await initializeListener();
    try {
        const token = await fetchAccessToken();
        avatar = new StreamingAvatar({ token });
        if (!avatar)
            throw new Error("Falha ao criar instância do avatar");
        await initVoiceChatOnce();
        // Registra handlers ANTES de iniciar a sessão para não perder eventos
        avatar.on(StreamingEvents.STREAM_READY, handleStreamReady);
        avatar.on(StreamingEvents.STREAM_DISCONNECTED, handleStreamDisconnected);
        avatar.on(StreamingEvents.AVATAR_START_TALKING, () => {
            messageParagraph?.remove();
            messageParagraph = null;
            optionsDiv.innerHTML = '';
            optionsDiv.classList.remove("show");
        });
        avatar.on(StreamingEvents.AVATAR_TALKING_MESSAGE, handleAvatarMessage);
        avatar.on(StreamingEvents.AVATAR_STOP_TALKING, () => {
            if (responseText) {
                showCurrentQuestion();
            }
            else {
                clearAllMessages();
            }
            resetQuestionBuffer();
        });
        avatar.on(StreamingEvents.USER_START, () => console.log("Usuário começou a falar"));
        avatar.on(StreamingEvents.USER_TALKING_MESSAGE, async (msg) => {
            const userSpeech = msg.detail?.message;
            console.log("Usuário falou:", userSpeech);
            if (userSpeech) {
                await handleUserSpeech(userSpeech);
            }
            else {
                console.warn("[Warning] Mensagem de fala vazia ou inválida:", msg);
            }
        });
        avatar.on(StreamingEvents.USER_STOP, () => console.log("Usuário parou de falar"));
        avatar.on(StreamingEvents.USER_SILENCE, () => console.log("Silêncio detectado"));
        avatar.on(StreamingEvents.USER_END_MESSAGE, async (msg) => {
            console.log("User end message:", msg);
        });
        const requestData = {
            quality: AvatarQuality.Medium,
            avatarName: "Marianne_Chair_Sitting_public",
            // avatarName: "7aeb808c773e4a69a126db39c344cf21",
            knowledgeId: "cdec788d1e244abd83d9c8d42cea1430",
            activityIdleTimeout: 60000,
            language: "pt",
        };
        console.log("Starting avatar with data:", requestData);
        sessionData = await avatar.createStartAvatar(requestData);
        console.log("Avatar session started:", sessionData);
        // Se o SDK suportar startVoiceChat, chamamos após a criação da sessão
        if (typeof avatar.startVoiceChat === 'function') {
            await avatar.startVoiceChat({ isInputAudioMuted: false }).catch((e) => console.warn('startVoiceChat failed', e));
        }
        loader.style.display = "none";
        toggleButton.disabled = false; // Libera novamente
    }
    catch (error) {
        console.error("Erro ao iniciar sessão:", error);
        if (error.response) {
            try {
                const errorData = await error.response.json();
                console.error("Detalhes do erro da API:", errorData);
            }
            catch {
                console.error("Não foi possível ler a resposta JSON");
            }
        }
        toggleButton.disabled = false; // Libera caso dê erro
    }
}
async function terminateAvatarSession() {
    toggleButton.disabled = true; // Bloqueia durante encerramento
    if (avatar && sessionData) {
        await avatar.stopAvatar();
    }
    try {
        videoElement.pause();
        videoElement.srcObject = null;
    }
    catch (e) { /* noop */ }
    avatar = null;
    sessionData = null;
    clearAllMessages();
    resetQuestionBuffer();
    toggleButton.disabled = false; // Libera de novo
}
// Inicialização
/// Evento de clique
toggleButton.addEventListener("click", handleToggle);
/// Evento Enter
document.addEventListener("keydown", async (e) => {
    if (e.code === "Enter" || e.key === "Enter") {
        await handleToggle();
    }
});
/// Handler do botão
async function handleToggle() {
    toggleButton.disabled = true; // Bloqueia imediatamente
    if (!sessionActive) {
        // INICIAR SESSÃO
        await initializeAvatarSession();
        toggleButton.classList.remove("start");
        toggleButton.classList.add("end");
        sessionIcon.style.transform = "rotate(135deg)";
        sessionActive = true;
    }
    else {
        // ENCERRAR SESSÃO
        await terminateAvatarSession();
        toggleButton.classList.remove("end");
        toggleButton.classList.add("start");
        sessionIcon.style.transform = "rotate(0deg)";
        sessionActive = false;
    }
    toggleButton.disabled = false; // Libera no final
}
