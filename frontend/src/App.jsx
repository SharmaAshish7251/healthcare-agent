import { useState, useEffect, useRef } from 'react';
import './index.css';
import Widget from './Widget.jsx';

const API_BASE = `http://${window.location.hostname}:5000/api`;

function App() {
  const [view] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'admin' ? 'admin' : 'patient';
  });

  const [language, setLanguage] = useState(null);
  const [isTtsEnabled, setIsTtsEnabled] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [settings, setSettings] = useState({
    model_provider: 'ollama',
    local_model: '',
    cloud_model: '',
    openai_api_key: '',
    show_main_chat: 'false'
  });

  const [newDoctor, setNewDoctor] = useState({ name: '', specialty: '', experience: '' });
  const [isListening, setIsListening] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    fetchAppointments();
    fetchDoctors();
    fetchSettings();
    const interval = setInterval(() => {
      fetchAppointments();
      fetchSettings();
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  async function fetchSettings() {
    try {
      const res = await fetch(`${API_BASE}/settings`);
      const data = await res.json();
      setSettings(prev => ({...prev, ...data}));
    } catch (err) { console.error(err); }
  }

  async function fetchDoctors() {
    try {
      const res = await fetch(`${API_BASE}/doctors`);
      const data = await res.json();
      setDoctors(data);
    } catch (err) { console.error(err); }
  }

  async function fetchAppointments() {
    try {
      const res = await fetch(`${API_BASE}/appointments`);
      const data = await res.json();
      if (Array.isArray(data)) setAppointments(data);
    } catch (err) { console.error(err); }
  }

  const updateSettings = async (updates) => {
    try {
      await fetch(`${API_BASE}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      });
      fetchSettings();
    } catch (err) { console.error(err); }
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
        body: JSON.stringify({ messages: newMessages, language })
      });
      const data = await response.json();
      setMessages(prev => [...prev, { role: 'assistant', content: data.content || "Error processing request." }]);
      fetchAppointments();
    } catch {
      setMessages(prev => [...prev, { role: 'assistant', content: "Backend unreachable." }]);
    } finally { setIsLoading(false); }
  };

  return (
    <div className={`app-container ${view === 'admin' ? 'admin-app' : ''}`}>
      <nav className={`top-nav glass ${view === 'admin' ? 'admin-top-nav' : ''}`}>
        <div className="nav-left">
          <div className="status-dot"></div>
          <h1>ACE Health</h1>
        </div>
        <div className="nav-right">
          {view === 'admin' ? (
            <a className="admin-exit-link" href="/">Patient view <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></a>
          ) : (
            <button className="btn-primary" style={{ padding: '8px 20px', fontSize: '0.9rem' }} onClick={() => window.open('?mode=admin', '_blank')}>Admin Portal</button>
          )}
        </div>
      </nav>

      <div className={`main-content ${view === 'admin' ? 'admin-main-content' : ''}`}>
        {view === 'patient' ? (
          <div className="patient-view">
            {(settings.show_main_chat === 'true' && language) ? (
              <div className="chat-section">
                <div className="chat-messages">
                  {messages.map((m, i) => (
                    <div key={i} className={`message-wrapper ${m.role}`}>
                      <div className="message-icon">{m.role === 'user' ? <i className="fad fa-user"></i> : <i className="fad fa-hospital"></i>}</div>
                      <div className={`message ${m.role}`}>{m.content}</div>
                    </div>
                  ))}
                  {isLoading && (
                    <div className="message-wrapper assistant">
                      <div className="message-icon"><i className="fad fa-hospital"></i></div>
                      <div className="message assistant loading">Analyzing symptoms...</div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              </div>
            ) : (
              <div className="hero-section">
                <div className="hero-content">
                  <span className="hero-tag">AI-Powered Healthcare</span>
                  <h2>Your Health, <br/><span style={{color: 'var(--primary)'}}>Intelligently</span> Managed.</h2>
                  <p>Experience the next generation of clinical support. Book appointments, analyze symptoms, and manage your health records with our advanced AI assistant.</p>
                  <div className="hero-actions">
                    <button className="btn-primary">Get Started</button>
                    <button className="btn-primary" style={{ background: 'white', color: 'var(--bg-dark)', border: '1px solid #e2e8f0', boxShadow: 'none' }}>Learn More</button>
                  </div>
                </div>
                <div className="hero-image">
                  <img src="https://cdn-icons-png.flaticon.com/512/8297/8297398.png" alt="Hero Illustration" />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="admin-view">
            <aside className="admin-sidebar" aria-label="Admin navigation">
              <div className="admin-sidebar-heading">
                <span className="admin-sidebar-mark"><i className="fa-solid fa-staff-snake" aria-hidden="true"></i></span>
                <div><strong>ACE Health</strong><small>CLINIC WORKSPACE</small></div>
              </div>
              <p className="admin-sidebar-label">WORKSPACE</p>
              <a className="admin-sidebar-link active" href="#admin-overview"><i className="fa-solid fa-chart-pie" aria-hidden="true"></i> Overview</a>
              <a className="admin-sidebar-link" href="#admin-practitioners"><i className="fa-solid fa-user-doctor" aria-hidden="true"></i> Practitioners</a>
              <a className="admin-sidebar-link" href="#admin-appointments"><i className="fa-regular fa-calendar-check" aria-hidden="true"></i> Appointments</a>
              <a className="admin-sidebar-link" href="#admin-settings"><i className="fa-solid fa-sliders" aria-hidden="true"></i> Settings</a>
              <div className="admin-sidebar-footer">
                <span className="admin-local-mark"><i className="fa-solid fa-database" aria-hidden="true"></i></span>
                <div><strong>Clinic records</strong><small>Local workspace</small></div>
              </div>
            </aside>

            <main className="admin-main">
              <header className="admin-page-header" id="admin-overview">
                <div>
                  <p className="admin-eyebrow">ACE HEALTH / ADMINISTRATION</p>
                  <h2>Clinic operations</h2>
                  <p className="admin-page-description">Manage your team, appointments, and assistant settings.</p>
                </div>
                <div className="admin-date-stamp">
                  <span>TODAY</span>
                  <strong>{new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())}</strong>
                </div>
              </header>

              <section className="admin-summary" aria-label="Clinic summary">
                <div className="admin-summary-item">
                  <span className="admin-summary-icon green"><i className="fa-solid fa-user-doctor" aria-hidden="true"></i></span>
                  <div><span>Practitioners</span><strong>{doctors.length}</strong></div>
                </div>
                <div className="admin-summary-item">
                  <span className="admin-summary-icon gold"><i className="fa-regular fa-calendar-check" aria-hidden="true"></i></span>
                  <div><span>Appointments listed</span><strong>{appointments.length}</strong></div>
                </div>
                <div className="admin-summary-provider">
                  <span className="admin-provider-indicator"></span>
                  <div><span>AI provider</span><strong>{({ ollama: 'Ollama', openai: 'OpenAI', omniroute: 'OmniRoute', google_ai_studio: 'Google AI Studio' })[settings.model_provider] || 'Ollama'}</strong></div>
                </div>
              </section>

              <div className="admin-workspace-grid">
                <section className="admin-panel" id="admin-practitioners">
                  <div className="admin-panel-heading">
                    <div><p className="admin-eyebrow">CARE TEAM</p><h3>Practitioners</h3></div>
                    <span className="admin-count">{doctors.length} listed</span>
                  </div>
                  <form className="admin-doctor-form" onSubmit={async e => {
                    e.preventDefault();
                    if (!newDoctor.name.trim() || !newDoctor.specialty.trim()) return;
                    await fetch(`${API_BASE}/doctors`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(newDoctor)
                    });
                    setNewDoctor({ name: '', specialty: '', experience: '' });
                    fetchDoctors();
                  }}>
                    <label className="admin-field"><span>Full name</span><input value={newDoctor.name} onChange={e => setNewDoctor({...newDoctor, name: e.target.value})} placeholder="e.g. Maya Chen" required /></label>
                    <label className="admin-field"><span>Specialty</span><input value={newDoctor.specialty} onChange={e => setNewDoctor({...newDoctor, specialty: e.target.value})} placeholder="e.g. Family medicine" required /></label>
                    <label className="admin-field"><span>Experience</span><input value={newDoctor.experience} onChange={e => setNewDoctor({...newDoctor, experience: e.target.value})} placeholder="e.g. 8 years" /></label>
                    <button className="admin-primary-button" type="submit"><i className="fa-solid fa-plus" aria-hidden="true"></i> Add practitioner</button>
                  </form>
                  <div className="admin-doctor-list">
                    {doctors.length ? doctors.map(doc => (
                      <div key={doc.id} className="admin-doctor-row">
                        <span className="admin-doctor-avatar">{doc.name?.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()}</span>
                        <div className="admin-doctor-details"><strong>{doc.name}</strong><span>{doc.specialty}{doc.experience ? ` · ${doc.experience}` : ''}</span></div>
                        <button className="admin-icon-button danger" type="button" title={`Remove ${doc.name}`} aria-label={`Remove ${doc.name}`} onClick={async () => {
                          await fetch(`${API_BASE}/doctors/${doc.id}`, { method: 'DELETE' });
                          fetchDoctors();
                        }}><i className="fa-regular fa-trash-can" aria-hidden="true"></i></button>
                      </div>
                    )) : <p className="admin-empty-state">No practitioners have been added.</p>}
                  </div>
                </section>

                <section className="admin-panel" id="admin-settings">
                  <div className="admin-panel-heading">
                    <div><p className="admin-eyebrow">PREFERENCES</p><h3>System settings</h3></div>
                    <span className="admin-settings-mark"><i className="fa-solid fa-sliders" aria-hidden="true"></i></span>
                  </div>
                  <label className="admin-field admin-select-field">
                    <span>Intelligence provider</span>
                    <select value={settings.model_provider} onChange={e => updateSettings({model_provider: e.target.value})}>
                      <option value="ollama">Local (Ollama)</option>
                      <option value="openai">OpenAI</option>
                      <option value="omniroute">OmniRoute</option>
                      <option value="google_ai_studio">Google AI Studio (Gemini)</option>
                    </select>
                  </label>
                  <label className="admin-field admin-select-field">
                    <span>Patient landing page</span>
                    <select value={settings.show_main_chat} onChange={e => updateSettings({show_main_chat: e.target.value})}>
                      <option value="true">Interactive chat</option>
                      <option value="false">Hero presentation</option>
                    </select>
                  </label>
                  <div className="admin-settings-note"><i className="fa-solid fa-circle-info" aria-hidden="true"></i><span>Changes apply to new conversations.</span></div>
                </section>
              </div>

              <section className="admin-panel admin-appointments-panel" id="admin-appointments">
                <div className="admin-panel-heading">
                  <div><p className="admin-eyebrow">SCHEDULING</p><h3>Appointments</h3></div>
                  <span className="admin-count">Latest {appointments.length}</span>
                </div>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead><tr><th scope="col">Patient</th><th scope="col">Date</th><th scope="col">Time</th><th scope="col">Reason</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>
                      {appointments.length ? appointments.map(app => (
                        <tr key={app.id}>
                          <td data-label="Patient"><strong>{app.patient_name || 'Name not provided'}</strong></td>
                          <td data-label="Date">{app.appointment_date || '—'}</td>
                          <td data-label="Time">{app.appointment_time || '—'}</td>
                          <td data-label="Reason">{app.reason || '—'}</td>
                          <td className="admin-table-action"><button className="admin-cancel-button" type="button" onClick={async () => {
                            await fetch(`${API_BASE}/appointments/${app.id}`, { method: 'DELETE' });
                            fetchAppointments();
                          }}><i className="fa-solid fa-xmark" aria-hidden="true"></i><span>Cancel</span></button></td>
                        </tr>
                      )) : <tr><td className="admin-empty-table" colSpan="5">No appointments yet.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>
              <footer className="admin-footer"><span>ACE HEALTH OPERATIONS</span><span>Updated automatically every 10 seconds</span></footer>
            </main>
          </div>
        )}
      </div>
      {view === 'patient' && <Widget config={{...settings, language}} setParentLanguage={setLanguage} />}
    </div>
  );
}

export default App;
