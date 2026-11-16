const express = require('express');
const cors = require('cors');
const db = require('./db');
const { isValidAppointmentDate } = require('./appointment-validation');
const { getChatResponse } = require('./agent');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Health Check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Settings Endpoints
app.get('/api/settings', (req, res) => {
    db.all(`SELECT key, value FROM settings`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        const settingsMap = {};
        rows.forEach(row => settingsMap[row.key] = row.value);
        res.json(settingsMap);
    });
});

app.patch('/api/settings', (req, res) => {
    const updates = req.body; // e.g. { model_provider: 'openai' }
    const keys = Object.keys(updates);
    
    db.serialize(() => {
        const stmt = db.prepare(`UPDATE settings SET value = ? WHERE key = ?`);
        keys.forEach(key => {
            stmt.run(updates[key], key);
        });
        stmt.finalize();
        res.json({ status: 'success' });
    });
});

// Doctor Endpoints
app.get('/api/doctors', (req, res) => {
    db.all(`SELECT * FROM doctors`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.post('/api/doctors', (req, res) => {
    const { name, specialty, experience } = req.body;
    db.run(`INSERT INTO doctors (name, specialty, experience) VALUES (?, ?, ?)`, 
        [name, specialty, experience], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id: this.lastID, status: 'success' });
    });
});

app.delete('/api/doctors/:id', (req, res) => {
    db.run(`DELETE FROM doctors WHERE id = ?`, req.params.id, function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ status: 'success' });
    });
});

// Chat Endpoint
app.post('/api/chat', async (req, res) => {
    try {
        const { messages, language } = req.body;
        if (!messages) return res.status(400).json({ error: "No messages provided" });

        const aiResponse = await getChatResponse(messages, language);
        res.json({ content: aiResponse });
    } catch (err) {
        console.error("Chat error:", err);
        res.status(500).json({ error: "Internal Clinical Engine Error" });
    }
});

// Appointment Endpoints
app.post('/api/appointments', (req, res) => {
    const { patient_name, appointment_date, appointment_time, reason } = req.body;
    
    if (!patient_name || !appointment_date || !appointment_time) {
        return res.status(400).json({ error: "Missing required appointment fields" });
    }

    if (!isValidAppointmentDate(appointment_date)) {
        return res.status(400).json({ error: "Appointment date must be today or later in YYYY-MM-DD format" });
    }

    const stmt = db.prepare(`INSERT INTO appointments (patient_name, appointment_date, appointment_time, reason) VALUES (?, ?, ?, ?)`);
    stmt.run(patient_name, appointment_date, appointment_time, reason, function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ id: this.lastID, status: 'success' });
    });
});

app.get('/api/appointments', (req, res) => {
    db.all(`SELECT * FROM appointments ORDER BY id DESC LIMIT 50`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

app.delete('/api/appointments/:id', (req, res) => {
    db.run(`DELETE FROM appointments WHERE id = ?`, req.params.id, function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ status: 'success' });
    });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Healthcare Backend running on port ${PORT}`);
});
