const express = require('express');
const cors = require('cors');
const PDFDocument = require('pdfkit');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');
const csv = require('csv-parser');

// OCR and Image Processing Libraries
const Tesseract = require('tesseract.js');
const sharp = require('sharp');

// Local database file
const DB_FILE = path.join(__dirname, 'receipts.json');
const BANK_STATEMENT_FILE = path.join(__dirname, 'bank-statement.csv');
const PAYMENT_SCREENSHOTS_DIR = path.join(__dirname, 'payment-screenshots');

// Initialize local database
if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify([]));
}

// Create payment screenshots directory
if (!fs.existsSync(PAYMENT_SCREENSHOTS_DIR)) {
    fs.mkdirSync(PAYMENT_SCREENSHOTS_DIR);
}

const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Multer for file uploads (including payment screenshots)
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        if (file.fieldname === 'paymentScreenshot') {
            cb(null, PAYMENT_SCREENSHOTS_DIR);
        } else {
            cb(null, 'uploads/');
        }
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    fileFilter: function (req, file, cb) {
        if (file.fieldname === 'paymentScreenshot') {
            // Allow images only for payment screenshots
            if (file.mimetype.startsWith('image/')) {
    return new Promise((resolve, reject) => {
        const results = [];
        if (!fs.existsSync(BANK_STATEMENT_FILE)) {
            resolve([]);
            return;
        }

        fs.createReadStream(BANK_STATEMENT_FILE)
            .pipe(csv())
            .on('data', (data) => results.push(data))
            .on('end', () => resolve(results))
            .on('error', (error) => reject(error));
    });
}

function verifyPaymentWithBank(studentName, studentId, amount, date) {
    return new Promise(async (resolve) => {
        try {
            const bankTransactions = await readBankStatement();

            // Find matching transaction
            const matchingTransaction = bankTransactions.find(transaction => {
                const transactionDate = new Date(transaction.Date);
                const receiptDate = new Date(date);
                const dateMatch = transactionDate.toDateString() === receiptDate.toDateString();

                const nameMatch = transaction['Student Name']?.toLowerCase().trim() === studentName.toLowerCase().trim();
                const idMatch = transaction['Student ID']?.trim() === studentId.trim();
                const amountMatch = parseFloat(transaction.Amount) === parseFloat(amount);

                return dateMatch && nameMatch && idMatch && amountMatch && transaction.Status === 'Completed';
            });

            if (matchingTransaction) {
                resolve({
                    verified: true,
                    transaction: matchingTransaction,
                    message: 'Payment verified against bank statement'
                });
            } else {
                resolve({
                    verified: false,
                    message: 'Payment not found in bank statement or details mismatch'
                });
            }
        } catch (error) {
            console.error('Error verifying payment:', error);
            resolve({
                verified: false,
                message: 'Error verifying payment with bank statement'
            });
        }
    });
}

// Routes

// Get all receipts
app.get('/api/receipts', (req, res) => {
  try {
    const receipts = readReceipts();
    res.json(receipts);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get receipt by ID
app.get('/api/receipts/:id', (req, res) => {
  try {
    const receipts = readReceipts();
    const receipt = receipts.find(r => r.id === req.params.id);
    if (!receipt) {
      return res.status(404).json({ error: 'Receipt not found' });
    }
    res.json(receipt);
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

    // Verify payment with bank statement
    const bankVerification = await verifyPaymentWithBank(studentName, studentId, amount, date);

    if (!bankVerification.verified) {
      return res.status(400).json({
        error: 'Payment verification failed',
        message: bankVerification.message,
        details: 'Payment details do not match bank statement records'
      });
    }

    const receipts = readReceipts();
    const receiptId = uuidv4();
    const receiptData = {
      id: receiptId,
      studentName,
      studentId,
      class: studentClass,
      amount: parseFloat(amount),
      date,
      description: description || '',
      status: 'verified',
      createdAt: new Date().toISOString(),
      hash: '', // Will be set after creation
      bankTransaction: bankVerification.transaction
    };

    // Generate hash for verification
    receiptData.hash = generateReceiptHash(receiptData);

    receipts.push(receiptData);
    writeReceipts(receipts);

    res.status(201).json({
      ...receiptData,
      bankVerification: bankVerification.message
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Verify receipt
app.post('/api/verify', (req, res) => {
  try {
    const { receiptId } = req.body;

    if (!receiptId) {
      return res.status(400).json({ error: 'Receipt ID is required' });
    }

    const receipts = readReceipts();
    const receipt = receipts.find(r => r.id === receiptId);
    if (!receipt) {
      return res.status(404).json({ error: 'Receipt not found' });
    }

    const currentHash = generateReceiptHash({
      id: receipt.id,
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
      receipt: receipt,
      message: isValid ? 'Receipt is authentic' : 'Receipt has been tampered with'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Generate PDF
app.get('/api/receipts/:id/pdf', (req, res) => {
  try {
    const receipts = readReceipts();
    const receipt = receipts.find(r => r.id === req.params.id);
    if (!receipt) {
      return res.status(404).json({ error: 'Receipt not found' });
    }

    // Create PDF
    const pdfDoc = new PDFDocument({ margin: 30 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=receipt-${req.params.id}.pdf`);
    pdfDoc.pipe(res);

    // College Header
    pdfDoc.fontSize(14).font('Helvetica-Bold').text('ShriVitthal Education and Research Institutes', { align: 'center' });
    pdfDoc.fontSize(16).font('Helvetica-Bold').text('COLLEGE OF ENGINEERING, PANDHARPUR', { align: 'center' });
    pdfDoc.fontSize(10).font('Helvetica').text('P.B. No 54 Gopalpur-Ranjani Road, Gopalpur', { align: 'center' });
    pdfDoc.text('Tal- Pandharpur 413304, Dist. Solapur', { align: 'center' });
    pdfDoc.moveDown(0.5);

    // Receipt Title
    pdfDoc.fontSize(12).font('Helvetica-Bold').text('(Student\'s Copy)', { align: 'right' });
    pdfDoc.fontSize(16).font('Helvetica-Bold').text('ONLINE BANK RECEIPT', { align: 'center' });
    pdfDoc.moveDown();

    // Receipt Details Table
    const tableTop = pdfDoc.y;
    const tableWidth = 550;
    const rowHeight = 25;

    // Draw table borders
    pdfDoc.rect(30, tableTop, tableWidth, rowHeight * 8).stroke();

    // Horizontal lines
    for (let i = 1; i <= 8; i++) {
      pdfDoc.moveTo(30, tableTop + rowHeight * i)
           .lineTo(30 + tableWidth, tableTop + rowHeight * i)
           .stroke();
    }

    // Vertical lines
    const colWidths = [80, 150, 100, 100, 120];
    let currentX = 30;
    for (let width of colWidths) {
      pdfDoc.moveTo(currentX, tableTop)
           .lineTo(currentX, tableTop + rowHeight * 8)
           .stroke();
      currentX += width;
    }

    // Table Headers
    pdfDoc.fontSize(10).font('Helvetica-Bold');
    pdfDoc.text('Receipt No.', 35, tableTop + 8);
    pdfDoc.text('Student Name', 115, tableTop + 8);
    pdfDoc.text('Branch Info', 270, tableTop + 8);
    pdfDoc.text('Receipt Date', 375, tableTop + 8);
    pdfDoc.text('Student ID', 485, tableTop + 8);

    // Table Data
    pdfDoc.font('Helvetica');
    pdfDoc.text(receipt.id.substring(0, 8), 35, tableTop + 8 + rowHeight);
    pdfDoc.text(receipt.studentName, 115, tableTop + 8 + rowHeight);
    pdfDoc.text(receipt.class, 270, tableTop + 8 + rowHeight);
    pdfDoc.text(receipt.date, 375, tableTop + 8 + rowHeight);
    pdfDoc.text(receipt.studentId, 485, tableTop + 8 + rowHeight);

    // Amount Section
    pdfDoc.font('Helvetica-Bold').text('Amount', 35, tableTop + 8 + rowHeight * 2);
    pdfDoc.font('Helvetica').text(`Rs.${receipt.amount}`, 115, tableTop + 8 + rowHeight * 2);

    // Particulars
    pdfDoc.font('Helvetica-Bold').text('Particulars', 35, tableTop + 8 + rowHeight * 3);
    pdfDoc.font('Helvetica').text(receipt.description || 'Fee Payment', 115, tableTop + 8 + rowHeight * 3, {
      width: 200,
      align: 'left'
    });

    // Received Thru
    pdfDoc.font('Helvetica-Bold').text('Received Thru', 35, tableTop + 8 + rowHeight * 4);
    pdfDoc.font('Helvetica').text('Online Transfer', 115, tableTop + 8 + rowHeight * 4);

    // Remarks
    pdfDoc.font('Helvetica-Bold').text('Remarks', 35, tableTop + 8 + rowHeight * 5);
    pdfDoc.font('Helvetica').text('Payment Successful', 115, tableTop + 8 + rowHeight * 5);

    // Narration
    pdfDoc.font('Helvetica-Bold').text('Narration', 35, tableTop + 8 + rowHeight * 6);
    pdfDoc.font('Helvetica').text(`Payment from ${receipt.studentName}`, 115, tableTop + 8 + rowHeight * 6, {
      width: 300,
      align: 'left'
    });

    // UPI REF NO
    pdfDoc.font('Helvetica-Bold').text('UPI REF NO', 35, tableTop + 8 + rowHeight * 7);
    pdfDoc.font('Helvetica').text(receipt.hash ? receipt.hash.substring(0, 16) : 'N/A', 115, tableTop + 8 + rowHeight * 7);

    // Amount in Words
    pdfDoc.moveDown(2);
    const amountInWords = numberToWords(receipt.amount);
    pdfDoc.fontSize(11).font('Helvetica-Bold').text('Amount in Words :', 30, pdfDoc.y);
    pdfDoc.font('Helvetica').text(`Indian Rupees ${amountInWords} only`, 120, pdfDoc.y);

    // Total Amount
    pdfDoc.moveDown();
    pdfDoc.font('Helvetica-Bold').text(`Rs.${receipt.amount}`, { align: 'right' });

    // Footer
    pdfDoc.moveDown(2);
    pdfDoc.fontSize(9).font('Helvetica');
    pdfDoc.text('(Receipt Subject to Realisation of Cheque/DD)', { align: 'center' });
    pdfDoc.text(`Generated on: ${new Date(receipt.createdAt).toLocaleString()}`, { align: 'center' });

    // Signature
    pdfDoc.moveDown(2);
    pdfDoc.fontSize(10).font('Helvetica-Bold').text('Authorized Signatory', { align: 'right' });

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
app.get('/api/search', (req, res) => {
  try {
    const { query } = req.query;
    const receipts = readReceipts();

    let filteredReceipts = receipts;
    if (query) {
      filteredReceipts = receipts.filter(receipt =>
        receipt.studentName.toLowerCase().includes(query.toLowerCase()) ||
        receipt.studentId.toLowerCase().includes(query.toLowerCase())
      );
    }

    res.json(filteredReceipts);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Start server
app.listen(port, () => {
  console.log(`Server running on port ${port}`);
  console.log(`Local database file: ${DB_FILE}`);
});
