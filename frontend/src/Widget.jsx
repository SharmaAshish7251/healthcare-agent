import { useState, useEffect, useRef } from 'react';
import './index.css';

const API_BASE = `http://${window.location.hostname}:5000/api`;

export default function Widget({ config = {}, setParentLanguage }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isTtsEnabled, setIsTtsEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [selectedLang, setSelectedLang] = useState(config.language || null);
  const [communicationMode, setCommunicationMode] = useState(null);
  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);

  const isVoiceAgent = communicationMode === 'voice';
  const shouldSpeak = isVoiceAgent || isTtsEnabled;

  const speak = (text) => {
    if (!shouldSpeak || !window.speechSynthesis || !text?.trim()) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = selectedLang === 'hi' ? 'hi-IN' : 'en-US';
    const voices = window.speechSynthesis.getVoices();
    const langPrefix = selectedLang === 'hi' ? 'hi' : 'en';
    const voice = voices.find(v => v.lang.startsWith(langPrefix) || v.lang.includes(langPrefix));
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  };

  const handleSend = async (overrideInput = null) => {
    const textToSend = overrideInput || input;
    if (!textToSend.trim() || isLoading) return;
    const newMessages = [...messages, { role: 'user', content: textToSend }];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: newMessages, language: selectedLang })
      });
      const data = await response.json();
      const assistantMsg = data.content || "Sorry, I encountered an error.";
      setMessages(prev => [...prev, { role: 'assistant', content: assistantMsg }]);
      if (shouldSpeak) speak(assistantMsg);
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', content: "Backend unreachable." }]);
    } finally {
      setIsLoading(false);
    }
  };

  const startListening = () => {
    if (!isVoiceAgent || isLoading) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }
    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = selectedLang === 'hi' ? 'hi-IN' : 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (transcript) handleSend(transcript);
    };
    recognition.start();
  };

  useEffect(() => {
    if (selectedLang && messages.length === 0) {
      const greeting = selectedLang === 'hi' 
        ? 'नमस्ते! मैं ACE क्लीनिकल सहायक हूँ। मैं आज आपकी कैसे मदद कर सकता हूँ?'
        : 'Hi! I am the ACE Clinical Assistant. How can I help you today?';
      setMessages([{ role: 'assistant', content: greeting }]);
      if (shouldSpeak && isOpen) speak(greeting);
    }
  }, [selectedLang, communicationMode, isOpen]);

  useEffect(() => {
    if (config.language) setSelectedLang(config.language);
  }, [config.language]);

  useEffect(() => {
    const loadVoices = () => window.speechSynthesis?.getVoices();
    loadVoices();
    window.speechSynthesis?.addEventListener('voiceschanged', loadVoices);
    return () => window.speechSynthesis?.removeEventListener('voiceschanged', loadVoices);
  }, []);

  const selectCommunication = (lang, mode) => {
    setMessages([]);
    setSelectedLang(lang);
    setCommunicationMode(mode);
    if (setParentLanguage) setParentLanguage(lang);
  };

  const resetCommunication = () => {
    window.speechSynthesis?.cancel();
    recognitionRef.current?.stop();
    setIsListening(false);
    setMessages([]);
    setSelectedLang(null);
    setCommunicationMode(null);
    setInput('');
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (isOpen) scrollToBottom();
  }, [messages, isOpen]);

  // Sensible defaults for alignment
  const alignment = config.widget_alignment || 'right';
  const offsetX = config.widget_offset_x || 40;
  const offsetY = config.widget_offset_y || 40;

  const dynamicStyles = {
    wrapper: {
      left: alignment === 'left' ? `${offsetX}px` : 'auto',
      right: alignment === 'right' ? `${offsetX}px` : 'auto',
      bottom: `${offsetY}px`,
      alignItems: alignment === 'left' ? 'flex-start' : 'flex-end'
    },
    header: {
      background: config.widget_color || '#0f172a'
    }
  };

  return (
    <div className="widget-wrapper" style={dynamicStyles.wrapper}>
      <div className={`widget-container glass ${isOpen ? 'visible' : ''}`}>
        <div className="widget-header" style={dynamicStyles.header}>
          <div className="status-dot"></div>
          <div style={{ flex: 1 }}>
            <h4>ACE Assistant</h4>
            <p>
              {selectedLang
                ? isVoiceAgent
                  ? 'Voice agent • tap mic to speak'
                  : 'Text chat'
                : 'Ready to help'}
            </p>
          </div>
          <div className="widget-header-actions">
            {selectedLang && !isVoiceAgent && (
              <button 
                className={`icon-btn-header ${isTtsEnabled ? 'active' : ''}`} 
                onClick={() => setIsTtsEnabled(!isTtsEnabled)}
                title="Read replies aloud"
              >
                <i className={`fa-solid ${isTtsEnabled ? 'fa-volume-high' : 'fa-volume-xmark'}`}></i>
              </button>
            )}
            {selectedLang && (
              <button className="icon-btn-header" onClick={resetCommunication} title="Change mode">
                <i className="fa-solid fa-arrow-rotate-left"></i>
              </button>
            )}
            <button className="icon-btn-header" onClick={() => setIsOpen(false)}>
              <i className="fa-solid fa-minus"></i>
            </button>
          </div>
        </div>

        <div className="widget-chat">
          {!selectedLang ? (
            <div className="widget-lang-selector">
              <h5>How would you like to communicate?</h5>
              <p className="mode-section-label">Text chat</p>
              <button className="lang-opt-btn" onClick={() => selectCommunication('en', 'text')}>
                <i className="fa-solid fa-keyboard"></i>
                <div className="lang-info">
                  <span>English</span>
                  <small>Type your message</small>
                </div>
              </button>
              <button className="lang-opt-btn" onClick={() => selectCommunication('hi', 'text')}>
                <i className="fa-solid fa-keyboard"></i>
                <div className="lang-info">
                  <span>हिंदी</span>
                  <small>संदेश टाइप करें</small>
                </div>
              </button>
              <p className="mode-section-label">Voice agent</p>
              <button className="lang-opt-btn voice-opt" onClick={() => selectCommunication('en', 'voice')}>
                <i className="fa-solid fa-microphone"></i>
                <div className="lang-info">
                  <span>English — Voice</span>
                  <small>Speak with mic • AI replies in voice</small>
                </div>
              </button>
              <button className="lang-opt-btn voice-opt" onClick={() => selectCommunication('hi', 'voice')}>
                <i className="fa-solid fa-microphone-lines"></i>
                <div className="lang-info">
                  <span>हिंदी — आवाज़</span>
                  <small>माइक से बोलें • AI आवाज़ में जवाब देगा</small>
                </div>
              </button>
            </div>
          ) : (
            <>
              {messages.map((m, i) => (
                <div key={i} className={`message-wrapper ${m.role}`}>
                  <div className={`message ${m.role}`}>{m.content}</div>
                </div>
              ))}
              {isLoading && (
                <div className="message-wrapper assistant">
                  <div className="message assistant" style={{fontStyle: 'italic', opacity: 0.6}}>Assistant is typing...</div>
                </div>
              )}
            </>
          )}
          <div ref={messagesEndRef} />
        </div>

        {selectedLang && (
          <div className="widget-input">
            {isVoiceAgent ? (
              <div className="voice-input-bar">
                <button
                  type="button"
                  className={`voice-mic-btn ${isListening ? 'listening' : ''}`}
                  onClick={startListening}
                  disabled={isLoading}
                  aria-label={isListening ? 'Stop listening' : 'Tap to speak'}
                >
                  <i className={`fa-solid ${isListening ? 'fa-stop' : 'fa-microphone'}`}></i>
                  <span>{isListening ? 'Listening…' : isLoading ? 'Thinking…' : 'Tap to speak'}</span>
                </button>
              </div>
            ) : (
              <div className="input-pill-wrapper">
                <input 
                  placeholder="Ask me anything..." 
                  value={input} 
                  onChange={(e) => setInput(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                />
                <button 
                  className="main-action-btn send" 
                  onClick={() => handleSend()}
                  style={{ background: 'none', color: 'var(--primary)', boxShadow: 'none' }}
                >
                  <i className="fa-solid fa-paper-plane"></i>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <button 
        className={`widget-bubble ${isOpen ? 'open' : ''}`} 
        onClick={() => setIsOpen(!isOpen)}
      >
        {isOpen ? <i className="fa-solid fa-xmark"></i> : <i className="fa-solid fa-comment-medical"></i>}
        {!isOpen && <div className="pulse-dot"></div>}
      </button>
    </div>
  );
}
