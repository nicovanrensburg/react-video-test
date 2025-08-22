# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a React application created with Create React App (CRA). It uses React 19 with the standard CRA toolchain including webpack, Babel, and ESLint.

## Development Commands

- `npm start` - Start development server (runs on http://localhost:3000)
- `npm test` - Run tests in interactive watch mode
- `npm run build` - Build for production
- `npm run eject` - Eject from CRA (one-way operation, avoid unless necessary)

## Project Structure

- `/src` - Main source code
  - `App.js` - Main application component
  - `index.js` - Application entry point with ReactDOM.createRoot
  - `App.css` and `index.css` - Styling files
  - `setupTests.js` - Jest test configuration
  - `reportWebVitals.js` - Performance monitoring setup

## Testing

Uses Jest and React Testing Library. Test files follow the pattern `*.test.js` and are located alongside source files.

## Architecture Notes

Standard CRA architecture with React 19:
- Uses `ReactDOM.createRoot` (React 18+ API)
- Wrapped in `React.StrictMode` for development warnings
- Single-page application structure