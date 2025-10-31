import StreamingAvatar, {
  AvatarQuality,
  StreamingEvents
} from "@heygen/streaming-avatar";

import type { StartAvatarRequest } from "@heygen/streaming-avatar";
import { AudioRecorder } from "./audio-handler";
import { assistantInstance, initializeAssistant } from './openai-assistant-instance';
import { listenerInstance, initializeListener } from './openai-listener-instance';
import { triggerFragrance } from './noar-api';


// Constantes e Variáveis de Estado
const videoElement = document.getElementById("avatarVideo") as HTMLVideoElement;
const toggleButton = document.getElementById("toggleSession") as HTMLButtonElement;
toggleButton.classList.add("start"); // estado inicial verde

const sessionIcon = document.getElementById("sessionIcon") as unknown as SVGElement;
const loader = document.getElementById("loader") as HTMLElement;
const optionsDiv = document.querySelector(".options") as HTMLElement;

let avatar: StreamingAvatar | null = null;
let sessionData: any = null;
let audioRecorder: AudioRecorder | null = null;
let messageParagraph: HTMLParagraphElement | null = null;
let questionBuffer = '';
let responseText: any = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let sessionActive = false;

// Nova variável para armazenar as alternativas atuais
let currentAlternatives = '';


// Utilitários

export async function sendToOpenAiAssistant(prompt: string): Promise<string | null> {
  try {
    const response = await assistantInstance.getResponse(prompt);
    return response || null;
  } catch (error) {
    console.error("Erro ao perguntar ao assistente:", error);
    return null;
  } 
}


export async function sendToListener(userChoice: string): Promise<number> {
  console.log("Função sendToListener chamada");
  console.log("User choice enviada ao listener:", userChoice);
  try {
    const response = await listenerInstance.getResponse(userChoice);

    if (!response) {
      console.warn("⚠️ Listener ocupado, ignorando tentativa simultânea.");
      return 0; // evita crash ou run duplicado
    }

    const code = parseInt(response.trim(), 10);
    return isNaN(code) ? 0 : code;
  } catch (error) {
    console.error("Erro ao perguntar ao listener:", error);
    return 0;
  }
}



async function speakText(text: string) {
  if (avatar && typeof avatar.speak === "function" && text) {
    try {
      await avatar.speak({ text });
    } catch (err) {
      console.error("Erro ao falar texto:", err);
    }
  }
}


async function initVoiceChatOnce() {
  if (audioRecorder) return; // já iniciado
  
  console.log("Inicializando chat de voz...");
  audioRecorder = new AudioRecorder((text) => speakText(text));
  await audioRecorder.startRecording();  // inicia a captura do microfone
  console.log("Chat de voz pronto para qualquer sessão.");
}


function showCurrentQuestion() {
  if (!optionsDiv) return;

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
async function handleUserSpeech(userText: string) {
  console.log("[User Speech]", userText);

  // Envia diretamente a escolha ao listener
  const fragranceCode = await sendToListener(userText);
  console.log("[Listener] Código retornado:", fragranceCode);

  // Se retornou um código válido (1–3), dispara a fragrância
  if (fragranceCode >= 1 && fragranceCode <= 3) {
    console.log(`[Noar] Fragrância ${fragranceCode}`);

    console.log("[Noar] Disparando fragrância agora...");
    const success = await triggerFragrance(fragranceCode);

    if (success) {
      console.log("[Noar] Fragrância disparada com sucesso!");
    } else {
      console.error("[Noar] Falha ao disparar fragrância");
    }
  } else if (fragranceCode === 0) {
    console.log("[Listener] Nenhuma fragrância correspondente detectada.");
  }

}


function clearAllMessages() {
  messageParagraph?.remove();

  if (!optionsDiv) return;
  optionsDiv.innerHTML = '';
  optionsDiv.classList.add('hidden');

  responseText = '';
  currentAlternatives = ''; // Limpa as alternativas armazenadas
  console.log(currentAlternatives);
}


function resetQuestionBuffer() {
  questionBuffer = '';
}

// Eventos e Handlers
async function handleAvatarMessage(event: any) {
  const msg = event.detail?.message as string;
  if (!msg) return;

  questionBuffer += msg;

  // Limpa o timer anterior, se existir
  if (debounceTimer) clearTimeout(debounceTimer);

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


function handleStreamReady(event: any) {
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
    } catch (err) {
      console.error("Erro ao iniciar vídeo:", err);
    } finally {
      videoElement.muted = false;
    }
  };
}


function handleStreamDisconnected() {
  videoElement.pause();
  try { videoElement.srcObject = null; } catch (e) { /* noop */ }
  videoElement.removeAttribute('src');

  // volta para estado inicial (start)
  toggleButton.classList.remove("end");
  toggleButton.classList.add("start");
  toggleButton.disabled = false;
  sessionIcon.style.transform = "rotate(0deg)"; 

  sessionActive = false; // garante que o toggle saiba que não há sessão
}

// Sessão do Avatar

async function fetchAccessToken(): Promise<string> {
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

    if (!avatar) throw new Error("Falha ao criar instância do avatar");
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
      } else {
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
      } else {
        console.warn("[Warning] Mensagem de fala vazia ou inválida:", msg);
      }
    });
    
    avatar.on(StreamingEvents.USER_STOP, () => console.log("Usuário parou de falar"));
    avatar.on(StreamingEvents.USER_SILENCE, () => console.log("Silêncio detectado"));
    
    avatar.on(StreamingEvents.USER_END_MESSAGE, async (msg) => {
      console.log("User end message:", msg);
    });


    const requestData: StartAvatarRequest = {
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
  } catch (error: any) {
    console.error("Erro ao iniciar sessão:", error);

    if (error.response) {
      try {
        const errorData = await error.response.json();
        console.error("Detalhes do erro da API:", errorData);
      } catch {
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

  try { videoElement.pause(); videoElement.srcObject = null; } catch (e) { /* noop */ }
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
  } else {
    // ENCERRAR SESSÃO
    await terminateAvatarSession();

    toggleButton.classList.remove("end");
    toggleButton.classList.add("start");
    sessionIcon.style.transform = "rotate(0deg)";

    sessionActive = false;
  }

  toggleButton.disabled = false; // Libera no final
}
