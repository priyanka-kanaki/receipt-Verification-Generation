const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');
const PDFDocument = require('pdfkit');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');

// Initialize Firebase Admin SDK
const serviceAccount = require('./firebase-service-account.json'); // You'll need to add this file
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: 'https://your-project-id.firebaseio.com' // Replace with your Firebase project URL
});

const db = admin.firestore();
const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Multer for file uploads
const upload = multer({ dest: 'uploads/' });

// AI-Driven Verification: Simple hash-based verification
function generateReceiptHash(receiptData) {
  const crypto = require('crypto');
  const data = JSON.stringify(receiptData);
  return crypto.createHash('sha256').update(data).digest('hex');
}

// Routes

// Get all receipts
app.get('/api/receipts', async (req, res) => {
  try {
    const receiptsRef = db.collection('receipts');
    const snapshot = await receiptsRef.get();
    const receipts = [];
    snapshot.forEach(doc => {
      receipts.push({ id: doc.id, ...doc.data() });
    });
    res.json(receipts);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get receipt by ID
app.get('/api/receipts/:id', async (req, res) => {
  try {
    const doc = await db.collection('receipts').doc(req.params.id).get();
    if (!doc.exists) {
      return res.status(404).json({ error: 'Receipt not found' });
    }
    res.json({ id: doc.id, ...doc.data() });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create new receipt
app.post('/api/receipts', async (req, res) => {
  try {
    const { studentName, studentId, class: studentClass, amount, date, description } = req.body;

    // Validate input
    if (!studentName || !studentId || !studentClass || !amount || !date) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    const receiptId = uuidv4();
    const receiptData = {
      studentName,
      studentId,
      class: studentClass,
      amount: parseFloat(amount),
      date,
      description: description || '',
      status: 'generated',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      hash: '' // Will be set after creation
    };

    // Add to database
    const docRef = await db.collection('receipts').doc(receiptId).set(receiptData);

    // Generate hash for verification
    receiptData.hash = generateReceiptHash(receiptData);
    await db.collection('receipts').doc(receiptId).update({ hash: receiptData.hash });

    res.status(201).json({ id: receiptId, ...receiptData });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Verify receipt
app.post('/api/verify', async (req, res) => {
  try {
    const { receiptId } = req.body;

    if (!receiptId) {
      return res.status(400).json({ error: 'Receipt ID is required' });
    }

    const doc = await db.collection('receipts').doc(receiptId).get();
    if (!doc.exists) {
      return res.status(404).json({ error: 'Receipt not found' });
    }

    const receipt = doc.data();
    const currentHash = generateReceiptHash({
      studentName: receipt.studentName,
      studentId: receipt.studentId,
      class: receipt.class,
      amount: receipt.amount,
      date: receipt.date,
      description: receipt.description,
      status: receipt.status,
      createdAt: receipt.createdAt
    });

    const isValid = currentHash === receipt.hash;
    res.json({
      valid: isValid,
      receipt: { id: doc.id, ...receipt },
      message: isValid ? 'Receipt is authentic' : 'Receipt has been tampered with'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Generate PDF
app.get('/api/receipts/:id/pdf', async (req, res) => {
  try {
    const doc = await db.collection('receipts').doc(req.params.id).get();
    if (!doc.exists) {
      return res.status(404).json({ error: 'Receipt not found' });
    }

    const receipt = doc.data();

    // Create PDF
    const pdfDoc = new PDFDocument();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=receipt-${req.params.id}.pdf`);
    pdfDoc.pipe(res);

    // PDF content
    pdfDoc.fontSize(20).text('Fee Receipt', { align: 'center' });
    pdfDoc.moveDown();
    pdfDoc.fontSize(12).text(`Receipt ID: ${req.params.id}`);
    pdfDoc.text(`Student Name: ${receipt.studentName}`);
    pdfDoc.text(`Student ID: ${receipt.studentId}`);
    pdfDoc.text(`Class: ${receipt.class}`);
    pdfDoc.text(`Amount: $${receipt.amount}`);
    pdfDoc.text(`Date: ${receipt.date}`);
    if (receipt.description) {
      pdfDoc.text(`Description: ${receipt.description}`);
    }
    pdfDoc.text(`Status: ${receipt.status}`);
    pdfDoc.text(`Generated on: ${receipt.createdAt.toDate().toLocaleString()}`);

    pdfDoc.end();
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Search receipts
app.get('/api/search', async (req, res) => {
  try {
    const { query, filter } = req.query;
    let receiptsRef = db.collection('receipts');

    // Simple search implementation
    const snapshot = await receiptsRef.get();
    const receipts = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      let matches = false;

      if (query) {
        matches = data.studentName.toLowerCase().includes(query.toLowerCase()) ||
                  data.studentId.toLowerCase().includes(query.toLowerCase());
      } else {
        matches = true;
      }

      if (matches) {
        receipts.push({ id: doc.id, ...data });
      }
    });

    res.json(receipts);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Start server
app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
