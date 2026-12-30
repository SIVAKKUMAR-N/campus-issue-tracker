const API = '/api';

const loginPage = document.getElementById('loginPage');
const dashboard = document.getElementById('dashboard');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const issuesTable = document.getElementById('issuesTable');
const searchInput = document.getElementById('searchInput');
const statusFilter = document.getElementById('statusFilter');
const dashboardMessage = document.getElementById('dashboardMessage');

let isAdmin = false;
let refreshId = 0;

// API Request
async function apiRequest(endpoint, options = {}) {
    const response = await fetch(API + endpoint, {
        ...options,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
            'Content-Type': 'application/json',
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok) {
        if (response.status === 401 && isAdmin) {
            showLogin();

            loginError.textContent =
                'Session expired. Please login again.';
        }

        throw new Error(data.error || 'Request failed');
    }

    return data;
}

// Show Login Page
function showLogin() {
    isAdmin = false;
    refreshId++;

    dashboard.classList.add('hidden');
    loginPage.classList.remove('hidden');

    issuesTable.replaceChildren();

    document.getElementById('password').value = '';

    document.getElementById('totalCount').textContent = '0';
    document.getElementById('pendingCount').textContent = '0';
    document.getElementById('progressCount').textContent = '0';
    document.getElementById('resolvedCount').textContent = '0';

    dashboardMessage.textContent = '';
    searchInput.value = '';
    statusFilter.value = 'All';
}

// Show Admin Dashboard
async function showDashboard() {
    isAdmin = true;

    loginPage.classList.add('hidden');
    dashboard.classList.remove('hidden');

    loginError.textContent = '';

    await refreshDashboard();
}

// Admin Login
loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const username =
        document.getElementById('username').value.trim();

    const password =
        document.getElementById('password').value;

    loginError.textContent = '';

    if (!username || !password) {
        loginError.textContent =
            'Username and password are required.';

        return;
    }

    try {
        await apiRequest('/auth/login', {
            method: 'POST',
            body: JSON.stringify({
                username,
                password
            })
        });

        document.getElementById('password').value = '';

        await showDashboard();

    } catch (error) {
        loginError.textContent = error.message;
    }
});

// Check Existing Login Session
async function checkLogin() {
    try {
        const data = await apiRequest('/auth/check');

        if (data.isAdmin) {
            await showDashboard();
        } else {
            showLogin();
        }

    } catch (error) {
        showLogin();
        loginError.textContent = error.message;
    }
}

// Verify Admin Session
async function verifySession() {
    if (!isAdmin) return false;

    const session = await apiRequest('/auth/check');

    if (!session.isAdmin) {
        showLogin();

        loginError.textContent =
            'Session expired. Please login again.';

        return false;
    }

    return isAdmin;
}

// Admin Logout
document.getElementById('logoutBtn')
    .addEventListener('click', async () => {

        try {
            await apiRequest('/auth/logout', {
                method: 'POST'
            });

            loginForm.reset();
            loginError.textContent = '';

            showLogin();

        } catch (error) {
            dashboardMessage.textContent = error.message;
            dashboardMessage.style.color = 'red';
        }
    });

// Load Dashboard Statistics
async function loadStats() {
    const stats = await apiRequest('/stats');

    if (!isAdmin) return;

    document.getElementById('totalCount')
        .textContent = stats.total || 0;

    document.getElementById('pendingCount')
        .textContent = stats.pending || 0;

    document.getElementById('progressCount')
        .textContent = stats.inProgress || 0;

    document.getElementById('resolvedCount')
        .textContent = stats.resolved || 0;
}

// Load Complaints
async function loadIssues() {
    const currentRefresh = ++refreshId;

    const params = new URLSearchParams();

    const search = searchInput.value.trim();
    const status = statusFilter.value;

    if (search) {
        params.set('search', search);
    }

    if (status !== 'All') {
        params.set('status', status);
    }

    const data = await apiRequest(
        '/issues?' + params.toString()
    );

    if (!isAdmin || currentRefresh !== refreshId) {
        return;
    }

    renderIssues(data.issues || []);
}

// Create Safe Table Cell
function createCell(value) {
    const td = document.createElement('td');

    td.textContent = value ?? '-';

    return td;
}

// Display Complaints
function renderIssues(issues) {
    issuesTable.replaceChildren();

    if (issues.length === 0) {
        const row = document.createElement('tr');

        const cell = createCell(
            'No complaints found.'
        );

        cell.colSpan = 7;
        cell.style.textAlign = 'center';

        row.appendChild(cell);
        issuesTable.appendChild(row);

        return;
    }

    issues.forEach(issue => {
        const row = document.createElement('tr');

        row.appendChild(
            createCell(issue.studentName)
        );

        row.appendChild(
            createCell(issue.title)
        );

        row.appendChild(
            createCell(issue.description)
        );

        row.appendChild(
            createCell(issue.category)
        );

        const date = issue.createdAt
            ? new Date(issue.createdAt).toLocaleString()
            : '-';

        row.appendChild(createCell(date));

        // Status Dropdown
        const statusCell =
            document.createElement('td');

        const select =
            document.createElement('select');

        const statuses = [
            'Pending',
            'In Progress',
            'Resolved'
        ];

        statuses.forEach(status => {
            const option =
                document.createElement('option');

            option.value = status;
            option.textContent = status;
            option.selected = issue.status === status;

            select.appendChild(option);
        });

        select.addEventListener('change', async () => {
            select.disabled = true;

            const success = await updateStatus(
                issue._id,
                select.value
            );

            if (!success) {
                select.value = issue.status;
            }

            select.disabled = false;
        });

        statusCell.appendChild(select);
        row.appendChild(statusCell);

        // Delete Button
        const actionCell =
            document.createElement('td');

        const deleteButton =
            document.createElement('button');

        deleteButton.textContent = 'Delete';
        deleteButton.className = 'delete-btn';

        deleteButton.addEventListener('click', () => {
            deleteIssue(issue._id);
        });

        actionCell.appendChild(deleteButton);
        row.appendChild(actionCell);

        issuesTable.appendChild(row);
    });
}

// Update Complaint Status
async function updateStatus(id, status) {
    try {
        if (!await verifySession()) {
            return false;
        }

        await apiRequest(`/issues/${id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status })
        });

        dashboardMessage.textContent =
            'Complaint status updated successfully.';

        dashboardMessage.style.color = 'green';

        await refreshDashboard();

        return true;

    } catch (error) {
        dashboardMessage.textContent = error.message;
        dashboardMessage.style.color = 'red';

        return false;
    }
}

// Delete Complaint
async function deleteIssue(id) {
    const confirmed = confirm(
        'Are you sure you want to delete this complaint?'
    );

    if (!confirmed) return;

    try {
        if (!await verifySession()) {
            return;
        }

        await apiRequest(`/issues/${id}`, {
            method: 'DELETE'
        });

        dashboardMessage.textContent =
            'Complaint deleted successfully.';

        dashboardMessage.style.color = 'green';

        await refreshDashboard();

    } catch (error) {
        dashboardMessage.textContent = error.message;
        dashboardMessage.style.color = 'red';
    }
}

// Refresh Dashboard
async function refreshDashboard() {
    if (!isAdmin) return;

    try {
        if (!await verifySession()) {
            return;
        }

        await Promise.all([
            loadStats(),
            loadIssues()
        ]);

    } catch (error) {
        dashboardMessage.textContent = error.message;
        dashboardMessage.style.color = 'red';
    }
}

// Search Complaints
let searchTimer;

searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);

    searchTimer = setTimeout(() => {
        refreshDashboard();
    }, 300);
});

// Filter Complaints
statusFilter.addEventListener('change', () => {
    refreshDashboard();
});

// Manual Refresh
document.getElementById('refreshBtn')
    .addEventListener('click', () => {
        refreshDashboard();
    });

// Socket.IO Refresh Control
let socketRefreshTimer;

function scheduleSocketRefresh() {
    if (!isAdmin) return;

    clearTimeout(socketRefreshTimer);

    socketRefreshTimer = setTimeout(() => {
        refreshDashboard();
    }, 500);
}

// Socket.IO Real-Time Updates
if (typeof io === 'function') {
    const socket = io();

    socket.on('connect', () => {
        scheduleSocketRefresh();
    });

    socket.on('issue:created', () => {
        scheduleSocketRefresh();
    });

    socket.on('issue:updated', () => {
        scheduleSocketRefresh();
    });

    socket.on('issue:deleted', () => {
        scheduleSocketRefresh();
    });

    socket.on('stats:updated', () => {
        scheduleSocketRefresh();
    });
}

// Automatic Session Verification
setInterval(async () => {
    if (!isAdmin) return;

    try {
        await verifySession();

    } catch (error) {
        console.error(
            'Session verification failed.'
        );
    }
}, 60000);

// Initialize Admin Portal
checkLogin();