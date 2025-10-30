// Global variables
let allReceipts = [];

// Utility functions
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    document.body.appendChild(notification);

    setTimeout(() => {
        notification.remove();
    }, 3000);
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString();
}

function formatCurrency(amount) {
    return `RS.${parseFloat(amount).toFixed(2)}`;
}

// Load dashboard data
async function loadDashboard() {
    try {
        const response = await fetch('/api/receipts');
        const receipts = await response.json();
        allReceipts = receipts;

        // Update stats
        document.getElementById('total-receipts').textContent = receipts.length;
        document.getElementById('verified-receipts').textContent = receipts.filter(r => r.status === 'verified').length;
        document.getElementById('pending-receipts').textContent = receipts.filter(r => r.status === 'generated').length;
        document.getElementById('total-amount').textContent = formatCurrency(receipts.reduce((sum, r) => sum + r.amount, 0));

        // Update recent receipts table
        const tbody = document.getElementById('recent-receipts-body');
        tbody.innerHTML = '';
        receipts.slice(0, 5).forEach(receipt => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${receipt.id.substring(0, 8)}...</td>
                <td>${receipt.studentName}</td>
                <td>${formatCurrency(receipt.amount)}</td>
                <td>${formatDate(receipt.date)}</td>
                <td>${receipt.status}</td>
                <td>
                    <button onclick="viewReceipt('${receipt.id}')" class="btn btn-secondary">View</button>
                </td>
            `;
            tbody.appendChild(row);
        });
    } catch (error) {
        console.error('Error loading dashboard:', error);
        showNotification('Error loading dashboard data', 'error');
    }
}

// Generate receipt
document.getElementById('receipt-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const formData = new FormData(e.target);
    const receiptData = {
        studentName: formData.get('studentName'),
        studentId: formData.get('studentId'),
        class: formData.get('studentClass'),
        amount: formData.get('amount'),
        date: formData.get('date'),
        description: formData.get('description')
    };

    try {
        const response = await fetch('/api/receipts', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(receiptData)
        });

        if (response.ok) {
            const result = await response.json();
            showNotification('Receipt generated successfully!', 'success');

            // Show receipt preview
            const preview = document.getElementById('receipt-preview');
            const details = document.getElementById('receipt-details');
            details.innerHTML = `
                <p><strong>Receipt ID:</strong> ${result.id}</p>
                <p><strong>Student Name:</strong> ${result.studentName}</p>
                <p><strong>Student ID:</strong> ${result.studentId}</p>
                <p><strong>Class:</strong> ${result.class}</p>
                <p><strong>Amount:</strong> ${formatCurrency(result.amount)}</p>
                <p><strong>Date:</strong> ${formatDate(result.date)}</p>
                ${result.description ? `<p><strong>Description:</strong> ${result.description}</p>` : ''}
            `;
            preview.style.display = 'block';

            // Set up PDF download
            document.getElementById('download-pdf').onclick = () => {
                window.open(`/api/receipts/${result.id}/pdf`, '_blank');
            };

            e.target.reset();
        } else {
            const error = await response.json();
            showNotification(error.error, 'error');
        }
    } catch (error) {
        console.error('Error generating receipt:', error);
        showNotification('Error generating receipt', 'error');
    }
});

// Verify receipt
document.getElementById('verify-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const receiptId = document.getElementById('receiptId').value;

    try {
        const response = await fetch('/api/verify', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ receiptId })
        });

        const result = await response.json();
        const resultDiv = document.getElementById('verification-result');
        const statusDiv = document.getElementById('verification-status');
        const infoDiv = document.getElementById('receipt-info');

        if (result.valid) {
            statusDiv.textContent = 'Receipt is Authentic!';
            statusDiv.style.color = '#27ae60';
        } else {
            statusDiv.textContent = 'Receipt Verification Failed!';
            statusDiv.style.color = '#e74c3c';
        }

        infoDiv.innerHTML = `
            <p><strong>Message:</strong> ${result.message}</p>
            <p><strong>Receipt ID:</strong> ${result.receipt.id}</p>
            <p><strong>Student Name:</strong> ${result.receipt.studentName}</p>
            <p><strong>Amount:</strong> ${formatCurrency(result.receipt.amount)}</p>
            <p><strong>Date:</strong> ${formatDate(result.receipt.date)}</p>
        `;

        resultDiv.style.display = 'block';
    } catch (error) {
        console.error('Error verifying receipt:', error);
        showNotification('Error verifying receipt', 'error');
    }
});

// Load history
async function loadHistory() {
    try {
        const response = await fetch('/api/receipts');
        const receipts = await response.json();

        const tbody = document.getElementById('history-body');
        tbody.innerHTML = '';
        receipts.forEach(receipt => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${receipt.id.substring(0, 8)}...</td>
                <td>${receipt.studentName}</td>
                <td>${receipt.studentId}</td>
                <td>${receipt.class}</td>
                <td>${formatCurrency(receipt.amount)}</td>
                <td>${formatDate(receipt.date)}</td>
                <td>${receipt.status}</td>
                <td>
                    <button onclick="viewReceipt('${receipt.id}')" class="btn btn-secondary">View</button>
                    <button onclick="downloadPDF('${receipt.id}')" class="btn btn-secondary">PDF</button>
                </td>
            `;
            tbody.appendChild(row);
        });
    } catch (error) {
        console.error('Error loading history:', error);
        showNotification('Error loading history', 'error');
    }
}

// Search receipts
document.getElementById('search-btn')?.addEventListener('click', async () => {
    const query = document.getElementById('search-input').value;

    try {
        const response = await fetch(`/api/search?query=${encodeURIComponent(query)}`);
        const receipts = await response.json();

        const tbody = document.getElementById('history-body');
        tbody.innerHTML = '';
        receipts.forEach(receipt => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${receipt.id.substring(0, 8)}...</td>
                <td>${receipt.studentName}</td>
                <td>${receipt.studentId}</td>
                <td>${receipt.class}</td>
                <td>${formatCurrency(receipt.amount)}</td>
                <td>${formatDate(receipt.date)}</td>
                <td>${receipt.status}</td>
                <td>
                    <button onclick="viewReceipt('${receipt.id}')" class="btn btn-secondary">View</button>
                    <button onclick="downloadPDF('${receipt.id}')" class="btn btn-secondary">PDF</button>
                </td>
            `;
            tbody.appendChild(row);
        });
    } catch (error) {
        console.error('Error searching receipts:', error);
        showNotification('Error searching receipts', 'error');
    }
});

// View receipt details in modal
async function viewReceipt(id) {
    try {
        const response = await fetch(`/api/receipts/${id}`);
        const receipt = await response.json();

        const modal = document.getElementById('receipt-modal');
        const content = document.getElementById('receipt-details-content');

        content.innerHTML = `
            <div class="receipt-detail-item">
                <strong>Receipt ID:</strong> ${receipt.id}
            </div>
            <div class="receipt-detail-item">
                <strong>Student Name:</strong> ${receipt.studentName}
            </div>
            <div class="receipt-detail-item">
                <strong>Student ID:</strong> ${receipt.studentId}
            </div>
            <div class="receipt-detail-item">
                <strong>Class:</strong> ${receipt.class}
            </div>
            <div class="receipt-detail-item">
                <strong>Amount:</strong> ₹${receipt.amount}
            </div>
            <div class="receipt-detail-item">
                <strong>Date:</strong> ${formatDate(receipt.date)}
            </div>
            <div class="receipt-detail-item">
                <strong>Status:</strong> ${receipt.status}
            </div>
            ${receipt.description ? `<div class="receipt-detail-item"><strong>Description:</strong> ${receipt.description}</div>` : ''}
            <div class="receipt-detail-item">
                <strong>Created At:</strong> ${new Date(receipt.createdAt).toLocaleString()}
            </div>
            <div class="receipt-detail-item">
                <strong>Verification Hash:</strong> ${receipt.hash ? receipt.hash.substring(0, 16) + '...' : 'N/A'}
            </div>
            <div class="receipt-detail-actions">
                <button onclick="downloadPDF('${receipt.id}')" class="btn-primary">Download PDF</button>
                <button onclick="verifyReceipt('${receipt.id}')" class="btn-secondary">Verify Receipt</button>
            </div>
        `;

        modal.style.display = 'block';

        // Close modal functionality
        const closeBtn = modal.querySelector('.close');
        closeBtn.onclick = () => {
            modal.style.display = 'none';
        };

        window.onclick = (event) => {
            if (event.target === modal) {
                modal.style.display = 'none';
            }
        };
    } catch (error) {
        console.error('Error viewing receipt:', error);
        showNotification('Error loading receipt details', 'error');
    }
}

// Verify receipt from modal
async function verifyReceipt(id) {
    try {
        const response = await fetch('/api/verify', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ receiptId: id })
        });

        const result = await response.json();

        if (result.valid) {
            showNotification('Receipt is authentic!', 'success');
        } else {
            showNotification('Receipt verification failed!', 'error');
        }
    } catch (error) {
        console.error('Error verifying receipt:', error);
        showNotification('Error verifying receipt', 'error');
    }
}

// Download PDF
function downloadPDF(id) {
    window.open(`/api/receipts/${id}/pdf`, '_blank');
}

// Admin functions
document.getElementById('test-db')?.addEventListener('click', async () => {
    try {
        const response = await fetch('/api/receipts');
        if (response.ok) {
            document.getElementById('db-status').innerHTML = '<p style="color: #27ae60;">Database connection successful!</p>';
        } else {
            document.getElementById('db-status').innerHTML = '<p style="color: #e74c3c;">Database connection failed!</p>';
        }
    } catch (error) {
        document.getElementById('db-status').innerHTML = '<p style="color: #e74c3c;">Database connection failed!</p>';
    }
});

// Load data based on current page
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('total-receipts')) {
        loadDashboard();
    } else if (document.getElementById('history-body')) {
        loadHistory();
    }
});
