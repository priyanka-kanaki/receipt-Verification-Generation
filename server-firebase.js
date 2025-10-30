const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');
const PDFDocument = require('pdfkit');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');

// Initialize Firebase Admin SDK for Realtime Database
const serviceAccount = require('./firebase-service-account.json'); // You'll need to add this file
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: 'https://ai-receipt-system-default-rtdb.firebaseio.com' // Replace with your Firebase Realtime Database URL
});

const db = admin.database();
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
    const receiptsRef = db.ref('receipts');
    const snapshot = await receiptsRef.once('value');
    const receipts = [];

    snapshot.forEach(childSnapshot => {
      receipts.push({
        id: childSnapshot.key,
        ...childSnapshot.val()
      });
    });

    res.json(receipts);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get receipt by ID
app.get('/api/receipts/:id', async (req, res) => {
  try {
    const receiptRef = db.ref(`receipts/${req.params.id}`);
    const snapshot = await receiptRef.once('value');

    if (!snapshot.exists()) {
      return res.status(404).json({ error: 'Receipt not found' });
    }

    res.json({ id: req.params.id, ...snapshot.val() });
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
      createdAt: new Date().toISOString(),
      hash: '' // Will be set after creation
    };

    // Generate hash for verification
    receiptData.hash = generateReceiptHash(receiptData);

    // Add to database
    await db.ref(`receipts/${receiptId}`).set(receiptData);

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

    const receiptRef = db.ref(`receipts/${receiptId}`);
    const snapshot = await receiptRef.once('value');

    if (!snapshot.exists()) {
      return res.status(404).json({ error: 'Receipt not found' });
    }

    const receipt = snapshot.val();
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
      receipt: { id: receiptId, ...receipt },
      message: isValid ? 'Receipt is authentic' : 'Receipt has been tampered with'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Generate PDF
app.get('/api/receipts/:id/pdf', async (req, res) => {
  try {
    const receiptRef = db.ref(`receipts/${req.params.id}`);
    const snapshot = await receiptRef.once('value');

    if (!snapshot.exists()) {
      return res.status(404).json({ error: 'Receipt not found' });
    }

    const receipt = snapshot.val();

    // Create PDF
    const pdfDoc = new PDFDocument({ margin: 50 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=receipt-${req.params.id}.pdf`);
    pdfDoc.pipe(res);

    // College Header
    pdfDoc.fontSize(18).font('Helvetica-Bold').text('SVERI\'s College of Engineering, Pandharpur', { align: 'center' });
    pdfDoc.fontSize(12).font('Helvetica').text('(An Autonomous Institute)', { align: 'center' });
    pdfDoc.fontSize(10).text('Affiliated to Punyashlok Ahilyadevi Holkar Solapur University, Solapur', { align: 'center' });
    pdfDoc.moveDown(0.5);

    // Receipt Title
    pdfDoc.fontSize(16).font('Helvetica-Bold').text('FEE RECEIPT', { align: 'center' });
    pdfDoc.moveDown();

    // Receipt Details Box
    const boxWidth = 500;
    const boxHeight = 200;
    const startX = (pdfDoc.page.width - boxWidth) / 2;
    let startY = pdfDoc.y;

    pdfDoc.rect(startX, startY, boxWidth, boxHeight).stroke();

    // Receipt Content
    pdfDoc.fontSize(12).font('Helvetica-Bold');
    let currentY = startY + 20;

    // Left Column
    pdfDoc.text('Receipt No:', startX + 20, currentY);
    pdfDoc.font('Helvetica').text(req.params.id, startX + 120, currentY);

    pdfDoc.font('Helvetica-Bold').text('Student Name:', startX + 20, currentY + 25);
    pdfDoc.font('Helvetica').text(receipt.studentName, startX + 120, currentY + 25);

    pdfDoc.font('Helvetica-Bold').text('Student ID:', startX + 20, currentY + 50);
    pdfDoc.font('Helvetica').text(receipt.studentId, startX + 120, currentY + 50);

    pdfDoc.font('Helvetica-Bold').text('Class:', startX + 20, currentY + 75);
    pdfDoc.font('Helvetica').text(receipt.class, startX + 120, currentY + 75);

    // Right Column
    pdfDoc.font('Helvetica-Bold').text('Date:', startX + 300, currentY);
    pdfDoc.font('Helvetica').text(receipt.date, startX + 350, currentY);

    pdfDoc.font('Helvetica-Bold').text('Amount:', startX + 300, currentY + 25);
    pdfDoc.font('Helvetica').text(`₹${receipt.amount}`, startX + 350, currentY + 25);

    pdfDoc.font('Helvetica-Bold').text('Payment Mode:', startX + 300, currentY + 50);
    pdfDoc.font('Helvetica').text('Online Transfer', startX + 350, currentY + 50);

    pdfDoc.font('Helvetica-Bold').text('Status:', startX + 300, currentY + 75);
    pdfDoc.font('Helvetica').text(receipt.status, startX + 350, currentY + 75);

    // Description
    if (receipt.description) {
      pdfDoc.font('Helvetica-Bold').text('Description:', startX + 20, currentY + 100);
      pdfDoc.font('Helvetica').text(receipt.description, startX + 20, currentY + 125, {
        width: boxWidth - 40,
        align: 'left'
      });
    }

    // Amount in Words
    const amountInWords = numberToWords(receipt.amount);
    pdfDoc.font('Helvetica-Bold').text('Amount in Words:', startX + 20, currentY + 150);
    pdfDoc.font('Helvetica').text(`Rupees ${amountInWords} Only`, startX + 20, currentY + 165, {
      width: boxWidth - 40,
      align: 'left'
    });

    // Footer
    pdfDoc.moveDown(2);
    pdfDoc.fontSize(10).font('Helvetica');
    pdfDoc.text('This is a computer generated receipt and does not require signature.', { align: 'center' });
    pdfDoc.text(`Generated on: ${new Date(receipt.createdAt).toLocaleString()}`, { align: 'center' });

    // Verification Hash (AI Feature)
    pdfDoc.moveDown();
    pdfDoc.fontSize(8).text(`Verification Code: ${receipt.hash ? receipt.hash.substring(0, 16) : 'N/A'}`, { align: 'center' });

    pdfDoc.end();
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Helper function to convert number to words
function numberToWords(num) {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];

  function convertLessThanOneThousand(n) {
    if (n === 0) return '';
    let result = '';

    if (n >= 100) {
      result += ones[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }

    if (n >= 20) {
      result += tens[Math.floor(n / 10)] + ' ';
      n %= 10;
    } else if (n >= 10) {
      result += teens[n - 10] + ' ';
      return result.trim();
    }

    if (n > 0) {
      result += ones[n] + ' ';
    }

    return result.trim();
  }

  if (num === 0) return 'Zero';

  let result = '';
  let crore = Math.floor(num / 10000000);
  let lakh = Math.floor((num % 10000000) / 100000);
  let thousand = Math.floor((num % 100000) / 1000);
  let remainder = num % 1000;

  if (crore > 0) result += convertLessThanOneThousand(crore) + ' Crore ';
  if (lakh > 0) result += convertLessThanOneThousand(lakh) + ' Lakh ';
  if (thousand > 0) result += convertLessThanOneThousand(thousand) + ' Thousand ';
  if (remainder > 0) result += convertLessThanOneThousand(remainder);

  return result.trim();
}

// Search receipts
app.get('/api/search', async (req, res) => {
  try {
    const { query } = req.query;
    const receiptsRef = db.ref('receipts');
    const snapshot = await receiptsRef.once('value');
    const receipts = [];

    snapshot.forEach(childSnapshot => {
      const receipt = childSnapshot.val();
      let matches = false;

      if (query) {
        matches = receipt.studentName.toLowerCase().includes(query.toLowerCase()) ||
                  receipt.studentId.toLowerCase().includes(query.toLowerCase());
      } else {
        matches = true;
      }

      if (matches) {
        receipts.push({ id: childSnapshot.key, ...receipt });
      }
    });

    res.json(receipts);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Start server
app.listen(port, () => {
  console.log(`Server running on port ${port} with Firebase Realtime Database`);
});
