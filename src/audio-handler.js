export class AudioRecorder {
    constructor(onTranscriptionComplete) {
        Object.defineProperty(this, "onTranscriptionComplete", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: onTranscriptionComplete
        });
        Object.defineProperty(this, "mediaRecorder", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "audioChunks", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: []
        });
        Object.defineProperty(this, "isRecording", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
    }
    /**
     * Inicia a gravação usando um stream já capturado (não chama getUserMedia internamente).
     */
    async startRecording() {
        try {
            console.log('Requesting microphone access...');
            const audioContext = new AudioContext({ sampleRate: 48000 });
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    sampleRate: audioContext.sampleRate,
                    channelCount: 1,
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false
                }
            });
            console.log('Using sample rate:', audioContext.sampleRate);
            console.log('Stream', stream);
            this.mediaRecorder = new MediaRecorder(stream);
            this.mediaRecorder.start(1000);
            this.audioChunks = [];
            this.isRecording = true;
            this.mediaRecorder.onstart = () => {
                console.log("MediaRecorder started");
            };
            this.mediaRecorder.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    this.audioChunks.push(event.data);
                }
            };
            console.log('Microphone access granted');
        }
        catch (error) {
            console.error('Error starting recording:', error);
        }
    }
    stopRecording() {
        if (this.mediaRecorder && this.isRecording) {
            console.log("Stopping recording...");
            this.mediaRecorder.stop();
            this.isRecording = false;
            this.mediaRecorder.onstop = async () => {
                console.log("Recording stopped, processing audio...");
                const audioBlob = new Blob(this.audioChunks, { type: "audio/webm" });
                console.log("Audio blob size:", audioBlob.size, "bytes");
                await this.sendToWhisper(audioBlob);
            };
            const stream = this.mediaRecorder.stream;
            stream.getTracks().forEach(track => track.stop());
        }
    }
    async sendToWhisper(audioBlob) {
        try {
            console.log("Sending audio to Whisper API...");
            const formData = new FormData();
            formData.append("file", audioBlob, "audio.webm");
            formData.append("model", "whisper-1");
            formData.append("language", "pt");
            const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${import.meta.env.VITE_OPENAI_API_KEY}`,
                },
                body: formData
            });
            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`HTTP error! status: ${response.status}, details: ${errorText}`);
            }
            const data = await response.json();
            const transcription = data.text;
            console.log("Received transcription:", transcription);
            this.onTranscriptionComplete(transcription);
        }
        catch (error) {
            console.error("Error transcribing audio:", error);
        }
    }
}
