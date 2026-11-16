const db = require('./db');
db.all('SELECT * FROM settings', [], (err, rows) => {
    if (err) throw err;
    console.log(JSON.stringify(rows, null, 2));
    process.exit(0);
});
