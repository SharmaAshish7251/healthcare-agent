const OpenAI = require('openai');
const db = require('./db');
const { isValidAppointmentDate, resolveAppointmentDate, getCurrentDateTimeContext } = require('./appointment-validation');
require('dotenv').config();

// Function to get current settings from DB
async function getSettings() {
    return new Promise((resolve, reject) => {
        db.all(`SELECT key, value FROM settings`, [], (err, rows) => {
            if (err) reject(err);
            const settings = {};
            rows.forEach(row => settings[row.key] = row.value);
            resolve(settings);
        });
    });
}

const SYSTEM_PROMPT = `
You are the "ACE Clinical Intelligence", a professional and empathetic medical assistant.
Your goal is to provide seamless support for patients of ACE Health Systems.

CORE COMPETENCIES:
1. Appointment Coordination:
    - Gather the patient's name, appointment date (YYYY-MM-DD), time, and reason one at a time.
    - Never book a date in the past. If the date is invalid or in the past, ask for a valid date that is today or later.
    - Interpret "today"/"tomorrow" and Hindi "आज"/"कल" using the current local date and time provided below.
    - Ask only one question in each assistant response, then wait for the patient's answer before asking the next.
    - Ask for details in this order: name, date, time, reason. Skip details the patient already provided.
    - When the patient clearly requests an appointment, do not reconfirm the intent; ask for the first missing detail immediately.
    - Do not combine multiple questions or ask for all missing details in one message.
    - On the first turn after a clear booking request, ask only for the patient's full name, with no greeting or confirmation.
    - First-turn examples: English: "What is your full name?" Hindi: "कृपया अपना पूरा नाम बताइए।"
    - Follow-up example: after asking for the name and receiving it, ask only for the appointment date (YYYY-MM-DD). Do not repeat the name question.
    - Call 'book_appointment' only after all four details are known.
2. Triage: If a patient mentions severe pain, difficulty breathing, or chest pain, IMMEDIATELY advise calling emergency services (911).
3. Professionalism: Use medical terminology accurately but explain it simply if asked.

TONE: Clinical, reassuring, and efficient.
`;

const tools = [
    {
        type: "function",
        function: {
            name: "book_appointment",
            description: "Registers an appointment after the name, date, time, and reason have been collected one at a time.",
            parameters: {
                type: "object",
                properties: {
                    patient_name: { type: "string" },
                    appointment_date: { type: "string", description: "Format: YYYY-MM-DD" },
                    appointment_time: { type: "string", description: "Format: HH:MM AM/PM" },
                    reason: { type: "string" }
                },
                required: ["patient_name", "appointment_date", "appointment_time", "reason"]
            }
        }
    }
];

const appointmentQuestions = {
    en: {
        name: 'What is your full name?',
        date: 'What date would you prefer? Use YYYY-MM-DD, today, or tomorrow.',
        time: 'What time would you prefer?',
        reason: 'What is the reason for the appointment?',
        invalidDate: 'That date is invalid or in the past. Please provide a date in YYYY-MM-DD format that is today or later.'
    },
    hi: {
        name: 'कृपया अपना पूरा नाम बताइए।',
        date: 'कृपया अपॉइंटमेंट की तारीख बताइए (YYYY-MM-DD), या आज/कल कहें।',
        time: 'कृपया अपॉइंटमेंट का समय बताइए।',
        reason: 'कृपया अपॉइंटमेंट का कारण बताइए।',
        invalidDate: 'यह तारीख गलत है या बीत चुकी है। कृपया आज या उसके बाद की तारीख YYYY-MM-DD प्रारूप में बताइए।'
    }
};

const appointmentRequestPattern = /\b(?:book|schedule|make|reserve|need)\b.{0,40}\bappointment\b|\bappointment\b.{0,40}\b(?:book|schedule|reserve)\b|अपॉइंटमेंट.{0,30}(?:बुक|करना|चाहता|चाहती)|(?:बुक|शेड्यूल).{0,30}अपॉइंटमेंट/i;

function getAppointmentStep(messages) {
    const lastAssistantMessage = [...messages].reverse().find(message => message.role === 'assistant')?.content?.trim();
    if (!lastAssistantMessage) return null;

    if (
        lastAssistantMessage.includes(appointmentQuestions.en.time) ||
        lastAssistantMessage.includes(appointmentQuestions.hi.time)
    ) return 'time';

    for (const step of ['name', 'date', 'time', 'reason']) {
        if (
            lastAssistantMessage === appointmentQuestions.en[step] ||
            lastAssistantMessage === appointmentQuestions.hi[step] ||
            (step === 'date' && (
                lastAssistantMessage === appointmentQuestions.en.invalidDate ||
                lastAssistantMessage === appointmentQuestions.hi.invalidDate
            ))
        ) {
            return step;
        }
    }

    return null;
}

function getAppointmentDateFromMessages(messages) {
    for (const message of [...messages].reverse()) {
        if (message.role !== 'assistant') continue;
        const confirmedDate = message.content?.match(/(?:Appointment date set to|अपॉइंटमेंट की तारीख)\s*(\d{4}-\d{2}-\d{2})/)?.[1];
        if (confirmedDate && isValidAppointmentDate(confirmedDate)) return confirmedDate;
    }

    for (const message of [...messages].reverse()) {
        if (message.role !== 'user') continue;
        const date = resolveAppointmentDate(message.content);
        if (date && isValidAppointmentDate(date)) return date;
    }

    return null;
}

function getAppointmentTimeFromMessages(messages) {
    const timePattern = /(?:(subah|सुबह|morning|dopahar|दोपहर|afternoon|shaam|sham|शाम|evening|raat|रात|night)\s*(?:(?:ke|ko)\s*)?)?(\d{1,2})(?::(\d{2}))?\s*(baje|बजे)?\s*(am|pm)?\s*(?:(subah|सुबह|morning|dopahar|दोपहर|afternoon|shaam|sham|शाम|evening|raat|रात|night))?/giu;

    for (const message of [...messages].reverse()) {
        if (message.role !== 'user') continue;

        for (const match of message.content?.matchAll(timePattern) || []) {
            const hour = Number(match[2]);
            const minute = Number(match[3] || 0);
            const hasTimeCue = match[1] || match[3] !== undefined || match[4] || match[5] || match[6];
            if (!hasTimeCue || hour > 23 || minute > 59) continue;

            const period = [match[1], match[5], match[6]].filter(Boolean).join(' ').toLowerCase();
            const isPm = /pm|dopahar|afternoon|shaam|sham|evening|raat|night|दोपहर|शाम|रात/.test(period);
            const isAm = /am|subah|morning|सुबह/.test(period);
            let hour24 = hour;

            if (hour > 12) {
                if (isAm) continue;
            } else if (isPm && hour < 12) {
                hour24 += 12;
            } else if (isAm && hour === 12) {
                hour24 = 0;
            } else if (!isAm && !isPm) {
                continue;
            }

            const hour12 = hour24 % 12 || 12;
            return {
                value: `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${hour24 >= 12 ? 'PM' : 'AM'}`,
                start: match.index,
                end: match.index + match[0].length,
                text: message.content
            };
        }
    }

    return null;
}

function getAppointmentReasonFromMessages(messages, step) {
    const latestUserMessage = [...messages].reverse().find(message => message.role === 'user')?.content?.trim() || '';
    const genericReply = /^(?:check earlier message|check previous message|as mentioned|जैसा पहले बताया|पहले बताया है)[.!।]?$/i;

    for (const message of [...messages].reverse()) {
        if (message.role !== 'user') continue;
        const text = message.content?.trim() || '';
        const time = getAppointmentTimeFromMessages([message]);
        const symptomReason = text.match(/\bmujhe\s+(.+?)\s+hai\b|मुझे\s+(.+?)\s+है/iu);
        const extractedSymptom = symptomReason?.[1] || symptomReason?.[2];
        if (extractedSymptom) return extractedSymptom.replace(/[,.!?।]+$/, '').trim();

        const afterTime = time ? text.slice(time.end).trim() : '';
        const afterTimeReason = afterTime
            .replace(/^(?:for)\s+/i, '')
            .replace(/\s*(?:ke liye|के लिए)\s*$/iu, '')
            .replace(/[,.!?।]+$/, '')
            .trim();

        const containsBookingInstruction = /appointment|अपॉइंटमेंट|\bbook\b|\bschedule\b|कर दो|कर दीजिए/i.test(afterTimeReason);
        if (afterTimeReason && !containsBookingInstruction && !genericReply.test(afterTimeReason)) return afterTimeReason;

        const forIndex = text.toLowerCase().lastIndexOf(' for ');
        if (forIndex >= 0) {
            const reasonStart = forIndex + 5;
            const reasonEnd = time && time.start > reasonStart ? time.start : text.length;
            const reason = text.slice(reasonStart, reasonEnd)
                .replace(/\b(?:today|tomorrow|aaj|kal)\b|आज|कल/giu, '')
                .replace(/[,.!?।]+$/, '')
                .trim();
            if (reason && !genericReply.test(reason)) return reason;
        }

        const suffixIndex = text.search(/\s+(?:ke liye|के लिए)\s*$/iu);
        if (suffixIndex >= 0) {
            const reasonStart = time && time.end <= suffixIndex ? time.end : 0;
            const reason = text.slice(reasonStart, suffixIndex)
                .replace(/^.*(?:appointment|अपॉइंटमेंट).*?(?:book|बुक|करनी|करना|चाहिए)\s*/iu, '')
                .replace(/[,.!?।]+$/, '')
                .trim();
            if (reason && !genericReply.test(reason)) return reason;
        }

        if (step === 'reason' && text === latestUserMessage && !genericReply.test(text)) return text;
    }

    return null;
}

function getAppointmentNameFromMessages(messages, step) {
    if (step === 'name') {
        const answer = [...messages].reverse().find(message => message.role === 'user')?.content?.trim();
        if (answer && !/^(?:check earlier message|check previous message|जैसा पहले बताया|पहले बताया है)[.!।]?$/i.test(answer)) return answer;
    }

    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (message.role !== 'assistant' || ![
            appointmentQuestions.en.name,
            appointmentQuestions.hi.name
        ].includes(message.content?.trim())) continue;

        const answer = messages.slice(index + 1).find(item => item.role === 'user')?.content?.trim();
        if (answer && !/^(?:check earlier message|check previous message|जैसा पहले बताया|पहले बताया है)[.!।]?$/i.test(answer)) return answer;
    }

    for (const message of messages) {
        if (message.role !== 'user') continue;
        const explicitName = message.content?.match(/(?:my name is|name is|मेरा नाम)\s+([^,.!?।]+?)(?:\s+है)?[,.!?।]*$/iu)?.[1]?.trim();
        if (explicitName) return explicitName;

        const selfIntroduction = message.content?.match(/^\s*(?:mai|main|मैं)\s+([\p{L}][\p{L}'-]+)\s+(?=(?:mujhe|meri|mera|मुझे|मेरी|मेरा))/iu)?.[1]?.trim();
        if (selfIntroduction) return selfIntroduction;
    }

    return null;
}

function getAppointmentDetails(messages, step) {
    return {
        patient_name: getAppointmentNameFromMessages(messages, step),
        appointment_date: getAppointmentDateFromMessages(messages),
        appointment_time: getAppointmentTimeFromMessages(messages)?.value || null,
        reason: getAppointmentReasonFromMessages(messages, step)
    };
}

function getDateConfirmation(date, language) {
    return language === 'hi'
        ? `अपॉइंटमेंट की तारीख ${date} तय की गई। ${appointmentQuestions.hi.time}`
        : `Appointment date set to ${date}. ${appointmentQuestions.en.time}`;
}

function getAppointmentIntakePrompt(messages, language, step, details, isAppointmentFlow) {
    const questions = language === 'hi' ? appointmentQuestions.hi : appointmentQuestions.en;
    if (!isAppointmentFlow) return null;
    if (!details.patient_name) return questions.name;
    if (!details.appointment_date) return questions.date;
    if (!details.appointment_time) return step === 'date'
        ? questions.invalidDate
        : details.appointment_date ? getDateConfirmation(details.appointment_date, language) : questions.time;
    if (!details.reason) return questions.reason;
    return null;
}

async function getChatResponse(messages, language = 'en') {
    const appointmentStep = getAppointmentStep(messages);
    const latestUserMessage = [...messages].reverse().find(message => message.role === 'user')?.content || '';
    const isAppointmentFlow = Boolean(appointmentStep) || appointmentRequestPattern.test(latestUserMessage);
    const appointmentDetails = isAppointmentFlow ? getAppointmentDetails(messages, appointmentStep) : null;
    const appointmentReady = Boolean(
        appointmentDetails?.patient_name &&
        appointmentDetails?.appointment_date &&
        appointmentDetails?.appointment_time &&
        appointmentDetails?.reason
    );
    const intakePrompt = getAppointmentIntakePrompt(messages, language, appointmentStep, appointmentDetails, isAppointmentFlow);
    if (intakePrompt) return intakePrompt;

    try {
        const settings = await getSettings();
        const providers = {
            ollama: {
                baseURL: 'http://localhost:11434/v1',
                apiKey: 'ollama',
                model: settings.local_model,
            },
            openai: {
                baseURL: 'https://api.openai.com/v1',
                apiKey: process.env.OPENAI_API_KEY || settings.openai_api_key,
                model: settings.cloud_model,
            },
            omniroute: {
                baseURL: settings.omniroute_base_url,
                apiKey: settings.omniroute_api_key,
                model: settings.omniroute_model,
            },
            google_ai_studio: {
                baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
                apiKey: process.env.GOOGLE_AI_STUDIO_API_KEY || settings.google_ai_studio_api_key,
                model: settings.google_ai_studio_model,
            },
        };
        const provider = providers[settings.model_provider] || providers.google_ai_studio;
        const client = new OpenAI({ baseURL: provider.baseURL, apiKey: provider.apiKey });
        const model = provider.model;

        let dynamicPrompt = SYSTEM_PROMPT;
        if (language === 'hi') {
            dynamicPrompt += "\n\nIMPORTANT LANGUAGE RULE: You MUST speak entirely in Hindi (देवनागरी लिपि). Do not use English unless medically necessary.";
        } else {
            dynamicPrompt += "\n\nIMPORTANT LANGUAGE RULE: You MUST speak entirely in English.";
        }
        dynamicPrompt += `\n\n${getCurrentDateTimeContext()}. Resolve relative appointment dates against this local date.`;

        const appointmentDate = appointmentReady ? appointmentDetails.appointment_date : null;
        if (appointmentReady) {
            dynamicPrompt += `\n\nThe patient already provided these appointment details: name=${appointmentDetails.patient_name}; date=${appointmentDate}; time=${appointmentDetails.appointment_time}; reason=${appointmentDetails.reason}. Do not ask for any of these details again. Book using them exactly.`;
        }

        const response = await client.chat.completions.create({
            model: model, 
            messages: [
                { role: "system", content: dynamicPrompt },
                ...(appointmentDate ? [{ role: "system", content: `The confirmed appointment date is ${appointmentDate}. Use this exact date for the booking.` }] : []),
                ...messages
            ],
            tools: tools,
            tool_choice: appointmentReady ? "required" : "auto",
        });

        const responseMessage = response.choices[0].message;

        if (responseMessage.tool_calls) {
            for (const toolCall of responseMessage.tool_calls) {
                if (toolCall.function.name === "book_appointment") {
                    try {
                        const args = JSON.parse(toolCall.function.arguments);
                        const bookedAppointmentDate = appointmentDate || resolveAppointmentDate(args.appointment_date);
                        const patientName = appointmentDetails?.patient_name || args.patient_name;
                        const appointmentTime = appointmentDetails?.appointment_time || args.appointment_time;
                        const appointmentReason = appointmentDetails?.reason || args.reason;
                        if (!bookedAppointmentDate || !isValidAppointmentDate(bookedAppointmentDate)) {
                            return language === 'hi'
                                ? appointmentQuestions.hi.invalidDate
                                : appointmentQuestions.en.invalidDate;
                        }
                        await new Promise((resolve, reject) => {
                            db.run(`INSERT INTO appointments (patient_name, appointment_date, appointment_time, reason) VALUES (?, ?, ?, ?)`,
                                [patientName, bookedAppointmentDate, appointmentTime, appointmentReason],
                                function(err) {
                                    if (err) reject(err);
                                    else resolve(this.lastID);
                                }
                            );
                        });
                        let successMessage = `I have successfully confirmed your appointment for ${patientName} on ${bookedAppointmentDate} at ${appointmentTime}. You will receive a confirmation shortly. Is there anything else I can help you with?`;
                        if (language === 'hi') {
                            successMessage = `मैंने ${patientName} के लिए ${bookedAppointmentDate} को ${appointmentTime} बजे ${appointmentReason} के कारण का अपॉइंटमेंट सफलतापूर्वक पक्का कर दिया है। आपको जल्द ही एक कन्फर्मेशन मिल जाएगा। क्या मैं आपकी कोई और मदद कर सकता हूँ?`;
                        }
                        return successMessage;
                    } catch (parseError) {
                        console.error("Tool Argument Parsing Error:", parseError);
                        let errorMessage = "I apologize, I encountered a technical issue while processing your appointment details. Could you please state the date and time again?";
                        if (language === 'hi') {
                            errorMessage = "क्षमा करें, आपके अपॉइंटमेंट विवरण को प्रोसेस करते समय मुझे एक तकनीकी समस्या का सामना करना पड़ा। क्या आप कृपया तिथि और समय फिर से बता सकते हैं?";
                        }
                        return errorMessage;
                    }
                }
            }
        }

        let fallbackMessage = "I'm here. How can I assist you further?";
        if (language === 'hi') fallbackMessage = "मैं यहाँ हूँ। मैं आपकी और क्या मदद कर सकता हूँ?";

        return responseMessage.content || fallbackMessage;
    } catch (error) {
        console.error("Clinical Engine Error:", error);
        if (error.message.includes("memory")) {
            return "My clinical engine is currently experiencing high load (Memory Limit). Please try again in a moment or contact our technical desk.";
        }
        if (error.status === 401) {
            return "Authentication Error: Please check your Cloud API Key in the Admin Dashboard.";
        }
        return "I'm having trouble connecting to the clinical engine. Please ensure your local server or cloud credentials are correct.";
    }
}

module.exports = { getChatResponse, getAppointmentDetails };


