const express = require('express');
const mysql = require('mysql2');
const app = express();

app.use(express.json());

// MySQL connection configuration
const dbConfig = {
    host: 'mysql-db',
    user: 'root',
    password: 'rootpassword',
    database: 'testdb',
    connectTimeout: 60000,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
};

// Create connection pool instead of single connection
const pool = mysql.createPool(dbConfig);

// Test connection function
function testConnection() {
    return new Promise((resolve, reject) => {
        pool.getConnection((err, connection) => {
            if (err) {
                reject(err);
            } else {
                connection.release();
                resolve(true);
            }
        });
    });
}

// Initialize database with retry
async function initDatabase(retries = 30, delay = 2000) {
    console.log('Waiting for MySQL to be ready...');
    
    for (let i = 0; i < retries; i++) {
        try {
            await testConnection();
            console.log('✓ Connected to MySQL successfully');
            
            // Create table
            const createTableSQL = `
                CREATE TABLE IF NOT EXISTS users (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    name VARCHAR(100) NOT NULL,
                    email VARCHAR(100) NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `;
            
            pool.query(createTableSQL, (err) => {
                if (err) {
                    console.error('Table creation error:', err.message);
                } else {
                    console.log('✓ Users table ready');
                }
            });
            return true;
            
        } catch (err) {
            console.log(`MySQL not ready yet (attempt ${i + 1}/${retries})...`);
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
    
    console.error('Failed to connect to MySQL after multiple attempts');
    return false;
}

// API endpoint to PUT data (add user)
app.post('/add-user', (req, res) => {
    const { name, email } = req.body;
    
    console.log('Adding user:', { name, email });
    
    if (!name || !email) {
        return res.status(400).json({ 
            error: 'Name and email are required',
            success: false 
        });
    }
    
    const query = 'INSERT INTO users (name, email) VALUES (?, ?)';
    pool.query(query, [name, email], (err, result) => {
        if (err) {
            console.error('Insert error:', err);
            return res.status(500).json({ 
                error: 'Database error: ' + err.message,
                success: false 
            });
        }
        
        console.log('User added, ID:', result.insertId);
        res.json({ 
            message: 'User added successfully!',
            userId: result.insertId,
            data: { name, email },
            success: true
        });
    });
});

// API endpoint to FETCH data (get all users)
app.get('/users', (req, res) => {
    console.log('Fetching users');
    
    pool.query('SELECT * FROM users ORDER BY created_at DESC', (err, results) => {
        if (err) {
            console.error('Fetch error:', err);
            return res.status(500).json({ 
                error: 'Database error: ' + err.message,
                success: false 
            });
        }
        
        console.log(`Found ${results.length} users`);
        res.json({ 
            message: 'Users fetched successfully!',
            count: results.length,
            users: results,
            success: true
        });
    });
});

// Health check
app.get('/health', async (req, res) => {
    try {
        await testConnection();
        res.json({ status: 'ok', message: 'Connected to MySQL' });
    } catch (err) {
        res.status(500).json({ status: 'error', message: 'MySQL not connected' });
    }
});

// Home page
app.get('/', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>MySQL App</title>
            <style>
                body { font-family: Arial; max-width: 600px; margin: 50px auto; padding: 20px; }
                input, button { padding: 10px; margin: 5px; border-radius: 5px; }
                .user { border: 1px solid #ccc; margin: 10px 0; padding: 10px; border-radius: 5px; background: #f9f9f9; }
                button { cursor: pointer; background: #007bff; color: white; border: none; padding: 10px 20px; }
                button:hover { background: #0056b3; }
                .error { color: red; padding: 10px; background: #ffe6e6; border-radius: 5px; }
                .success { color: green; padding: 10px; background: #e6ffe6; border-radius: 5px; }
                .loading { color: blue; }
                h1 { color: #333; }
                hr { margin: 20px 0; }
            </style>
        </head>
        <body>
            <h1>✅ MySQL Database App</h1>
            <p>Status: <span id="status">Checking...</span></p>
            
            <h2>Add User (PUT data into MySQL)</h2>
            <form id="addForm">
                <input type="text" id="name" placeholder="Name" required style="width: 200px;">
                <input type="email" id="email" placeholder="Email" required style="width: 250px;">
                <button type="submit">Add User</button>
            </form>
            <div id="addMessage"></div>
            
            <hr>
            
            <h2>All Users (FETCH data from MySQL)</h2>
            <button onclick="loadUsers()">🔄 Refresh Users</button>
            <div id="usersList">Loading users...</div>
            
            <script>
                // Check health
                async function checkHealth() {
                    try {
                        const response = await fetch('/health');
                        const data = await response.json();
                        document.getElementById('status').innerHTML = 
                            data.status === 'ok' ? '✅ Connected to MySQL' : '❌ Not connected';
                    } catch (error) {
                        document.getElementById('status').innerHTML = '❌ Connection failed';
                    }
                }
                
                // Load users
                async function loadUsers() {
                    const usersDiv = document.getElementById('usersList');
                    usersDiv.innerHTML = '<div class="loading">Loading users...</div>';
                    
                    try {
                        const response = await fetch('/users');
                        const data = await response.json();
                        
                        if (data.success && data.users && data.users.length > 0) {
                            usersDiv.innerHTML = data.users.map(user => 
                                '<div class="user">' +
                                    '<strong>📝 ' + escapeHtml(user.name) + '</strong><br>' +
                                    '📧 Email: ' + escapeHtml(user.email) + '<br>' +
                                    '🕒 Added: ' + new Date(user.created_at).toLocaleString() +
                                '</div>'
                            ).join('');
                        } else {
                            usersDiv.innerHTML = '<p>📭 No users yet. Add one above!</p>';
                        }
                    } catch (error) {
                        usersDiv.innerHTML = '<div class="error">❌ Error loading users: ' + error.message + '</div>';
                    }
                }
                
                // Add user
                document.getElementById('addForm').onsubmit = async (e) => {
                    e.preventDefault();
                    const name = document.getElementById('name').value;
                    const email = document.getElementById('email').value;
                    const msgDiv = document.getElementById('addMessage');
                    
                    msgDiv.innerHTML = '<div class="loading">Adding user...</div>';
                    
                    try {
                        const response = await fetch('/add-user', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ name, email })
                        });
                        
                        const result = await response.json();
                        
                        if (result.success) {
                            msgDiv.innerHTML = '<div class="success">✅ ' + result.message + '</div>';
                            document.getElementById('addForm').reset();
                            loadUsers();
                        } else {
                            msgDiv.innerHTML = '<div class="error">❌ Error: ' + (result.error || 'Unknown error') + '</div>';
                        }
                    } catch (error) {
                        msgDiv.innerHTML = '<div class="error">❌ Network error: ' + error.message + '</div>';
                    }
                    
                    setTimeout(() => {
                        if (msgDiv.innerHTML) msgDiv.innerHTML = '';
                    }, 3000);
                };
                
                function escapeHtml(str) {
                    if (!str) return '';
                    return str.replace(/[&<>]/g, function(m) {
                        if (m === '&') return '&amp;';
                        if (m === '<') return '&lt;';
                        if (m === '>') return '&gt;';
                        return m;
                    });
                }
                
                // Initial load
                checkHealth();
                loadUsers();
                
                // Auto-refresh every 10 seconds
                setInterval(() => {
                    checkHealth();
                    loadUsers();
                }, 10000);
            </script>
        </body>
        </html>
    `);
});

// Start server after database is ready
const PORT = 3000;
app.listen(PORT, async () => {
    console.log(`Server running on http://localhost:${PORT}`);
    await initDatabase();
    console.log('=================================');
    console.log('✓ App is ready to use!');
    console.log('✓ Open http://localhost:8080 in browser');
    console.log('=================================');
});