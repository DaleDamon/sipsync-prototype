// Browser protections and size limits, applied before any route.
const cors = require('cors');
const express = require('express');
const { adminAuth, superAdminAuth } = require('./adminAuth');

// Websites whose pages may call this server.
const SITES = ['https://sipsync.tech', 'https://www.sipsync.tech', 'https://sipsync.onrender.com', 'http://localhost:3000'];

const headers = (req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'Strict-Transport-Security': 'max-age=31536000',
  });
  next();
};

// Only the portal sends anything big: menu photos and PDFs, and whole wine
// lists. It has to prove who it is before the server reads them.
const admin = [adminAuth, superAdminAuth];
const applyProtections = (app) => {
  app.disable('x-powered-by');
  app.use(headers);
  app.use(cors({ origin: SITES, maxAge: 86400 }));
  app.use('/api/ai', admin, express.json({ limit: '50mb' }));
  app.post('/api/wines/restaurant/:restaurantId/batch', admin, express.json({ limit: '10mb' }));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
};

// Bad input gets a short answer, and no error shows the server's insides.
const answerErrors = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error('[SERVER] Unhandled error:', error);
  return res.status(status).json({
    error: status === 413 ? 'That is too large to send.' : status === 500 ? 'Something went wrong.' : 'The request could not be read.',
  });
};

module.exports = { applyProtections, answerErrors };
