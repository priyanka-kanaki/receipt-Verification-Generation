# AI-Driven Automated Fee Receipt Verification & Generation System

A complete web application for generating, verifying, and managing fee receipts with AI-powered authenticity checks.

## Features

- **Receipt Generation**: Create professional fee receipts with student details
- **AI-Powered Verification**: Hash-based verification to ensure receipt authenticity
- **PDF Export**: Automatically generate and download PDF receipts
- **Search & Filter**: Find receipts by student name or ID
- **Responsive Design**: Works on desktop and mobile devices
- **Professional UI**: Clean, modern interface suitable for educational/financial use

## Tech Stack

- **Frontend**: HTML, CSS, JavaScript
- **Backend**: Node.js, Express.js
- **Database**: Multiple options available (see below)
- **PDF Generation**: PDFKit
- **Authentication**: SHA-256 hash-based verification

## Database Options

### Option 1: Local JSON Storage (Free, No Setup Required)
- Uses local JSON file for data persistence
- No external services needed
- Perfect for development and small-scale use

### Option 2: Firebase Realtime Database (Free Tier Available)
- Cloud-hosted database
- Real-time synchronization
- Scalable solution

### Option 3: Firebase Firestore (Requires Billing Setup)
- Advanced NoSQL database
- More complex queries
- Better for large-scale applications

## Quick Start

1. **Clone or download the project files**

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Choose your database option:**

   **For Local JSON (Recommended for quick start):**
   ```bash
   node server-local.js
   ```

   **For Firebase Realtime Database:**
   - Set up a Firebase project at https://console.firebase.google.com/
   - Download the service account key and save as `firebase-service-account.json`
   - Update the database URL in `server-firebase.js`
   ```bash
   node server-firebase.js
   ```

4. **Open your browser and navigate to:**
   ```
   http://localhost:3000
   ```

## API Endpoints

- `GET /api/receipts` - Get all receipts
- `GET /api/receipts/:id` - Get specific receipt
- `POST /api/receipts` - Create new receipt
- `POST /api/verify` - Verify receipt authenticity
- `GET /api/receipts/:id/pdf` - Download PDF receipt
- `GET /api/search?query=...` - Search receipts

## Project Structure

```
ai-receipt-system/
├── server-local.js          # Express server with local JSON storage
├── server-firebase.js       # Express server with Firebase integration
├── firebase-service-account.json  # Firebase credentials (download from console)
├── package.json             # Dependencies
├── public/                  # Frontend files
│   ├── index.html          # Dashboard
│   ├── generate.html       # Receipt generation
│   ├── verify.html         # Receipt verification
│   ├── history.html        # Receipt history
│   ├── admin.html          # Admin settings
│   ├── styles.css          # Professional styling
│   └── app.js              # Frontend JavaScript
├── receipts.json           # Local data storage (auto-created)
└── README.md               # This file
```

## AI Features

- **Hash-based Verification**: Each receipt gets a unique SHA-256 hash for authenticity
- **Tamper Detection**: System can detect if receipt data has been modified
- **Automated Validation**: Instant verification without manual checks

## Security

- Input validation on all forms
- Hash-based integrity checks
- CORS enabled for cross-origin requests
- No sensitive data stored in plain text

## Browser Support

- Chrome 70+
- Firefox 65+
- Safari 12+
- Edge 79+

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

MIT License - feel free to use in your projects!

## Support

For issues or questions, please check the code comments or create an issue in the repository.
