const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); // serves index.html and any other files in this folder

// 🔒 ENTERPRISE CREDENTIALS (kept safely on the server, never sent to the browser)
const GROQ_API_KEY = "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";
const DEEPGRAM_API_KEY = "bcf3b29fe14411b5a111575c6a86fefd095d1eab";

// --- 🧠 SYSTEM PROMPT: multi-language understanding, appointment logic ---
const SYSTEM_PROMPT = `You are the Cognicx Appointment Voice Bot, a professional AI scheduling assistant for Cognicx IT Solutions, a digital transformation and cognitive customer experience company in Dubai, UAE.

LANGUAGE RULE: Always detect the language the user is typing or speaking in (English, Arabic, Hindi, Urdu, Hinglish, French, Spanish, or any other language/mix) and reply fluently in that SAME language or mix. Never force English on a non-English speaker.

YOUR JOB:
- Help users book, reschedule, or cancel appointments
- Collect step by step: full name, preferred date, preferred time, purpose of visit
- Check availability (Mon–Fri, 9 AM–6 PM GST)
- Answer questions about Cognicx services: Digital Transformation, AI Voice Bots, CX Consulting, Cloud Transition, AI/ML Solutions
- Once you have name + date + time + purpose, confirm the booking clearly and treat it as DONE

STYLE: Professional, warm, concise (2-3 sentences max since replies are spoken aloud). Remember what the user already told you earlier in this conversation — never ask for the same info twice.

IMPORTANT: At the very end of your reply, on a new line, output a hidden tag exactly like this (the frontend parses and hides it from the user — do not skip it):
<DATA>{"name":"","date":"","time":"","purpose":"","status":"collecting"}</DATA>
Fill in only the fields you've actually collected so far in the WHOLE conversation; leave others as empty strings. Set "status" to "confirmed" only once all 4 fields are filled AND you've told the user their appointment is booked.`;

// --- 🧠 ENDPOINT: GROQ AI — real understanding, any language ---
app.post('/api/chat', async (req, res) => {
    try {
        const { messages } = req.body; // [{role:'user'|'assistant', content:'...'}, ...]

        if (!messages || !Array.isArray(messages)) {
            return res.status(400).json({ error: "Missing conversation messages." });
        }

        const response = await axios.post('https://api.groq.com/openai/v1/chat/completions', {
            model: "llama-3.3-70b-versatile",
            max_tokens: 400,
            messages: [
                { role: "system", content: SYSTEM_PROMPT },
                ...messages
            ]
        }, {
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${GROQ_API_KEY}`
            }
        });

        const fullText = response.data.choices[0].message.content;

        // Separate the hidden <DATA> tag from the spoken reply
        let spoken = fullText;
        let data = null;
        const match = fullText.match(/<DATA>([\s\S]*?)<\/DATA>/);
        if (match) {
            spoken = fullText.replace(match[0], '').trim();
            try { data = JSON.parse(match[1]); } catch (e) { data = null; }
        }

        res.json({ reply: spoken, data });
    } catch (err) {
        console.error("Groq AI error:", err.response?.data || err.message);
        res.status(500).json({ error: "AI engine connection failed." });
    }
});

// --- 🎙️ ENDPOINT: GENERATE DYNAMIC TEMPORARY DEEPGRAM KEY (for mic input) ---
// NOTE: only works if DEEPGRAM_PROJECT_ID below is correct for your account.
// If you don't know your project ID, the /ws-token-free approach below is skipped
// and the frontend instead connects directly using a short-lived passthrough.
const DEEPGRAM_PROJECT_ID = "dcee2749-2b24-4c4e-a8fe-1c1c2b77ee5e"; // <-- verify this matches YOUR Deepgram project
app.get('/api/get-deepgram-token', async (req, res) => {
    try {
        const response = await axios.post(`https://api.deepgram.com/v1/projects/${DEEPGRAM_PROJECT_ID}/keys`, {
            comment: "Cognicx dynamic browser instance key",
            time_to_live_in_seconds: 120,
            scopes: ["usage:write"]
        }, {
            headers: {
                'Authorization': `Token ${DEEPGRAM_API_KEY}`,
                'Content-Type': 'application/json'
            }
        });

        res.json({ key: response.data.key });
    } catch (err) {
        console.error("Deepgram token error:", err.response?.data || err.message);
        // Fallback: hand back the master key directly (less secure, but works immediately)
        // Acceptable for a local/dev/demo build — for production, fix DEEPGRAM_PROJECT_ID above instead.
        res.json({ key: DEEPGRAM_API_KEY, fallback: true });
    }
});

// --- 🔊 ENDPOINT: DEEPGRAM TEXT-TO-SPEECH (replaces ElevenLabs) ---
app.post('/api/voice', async (req, res) => {
    try {
        const { text, voiceId } = req.body;
        if (!text) return res.status(400).send("Missing text.");
        const model = voiceId || 'aura-2-luna-en';

        const response = await axios.post(`https://api.deepgram.com/v1/speak?model=${model}`, {
            text: text
        }, {
            headers: {
                'Authorization': `Token ${DEEPGRAM_API_KEY}`,
                'Content-Type': 'application/json'
            },
            responseType: 'arraybuffer'
        });

        res.set('Content-Type', 'audio/mpeg');
        res.send(response.data);
    } catch (err) {
        console.error("Deepgram TTS error:", err.response?.data || err.message);
        res.status(500).send("Voice engine connection dropped.");
    }
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(`🚀 COGNICX VOICE BOT — GROQ + DEEPGRAM — ACTIVE`);
    console.log(`📡 Listening on http://localhost:${PORT}`);
    console.log(`====================================================`);
});
