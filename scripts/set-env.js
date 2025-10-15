#!/usr/bin/env node

/**
 * Environment setup script for YooY Land App
 * Usage: node scripts/set-env.js [development|staging|production]
 */

const fs = require('fs');
const path = require('path');

const environments = {
  development: {
    EXPO_PUBLIC_ENVIRONMENT: 'development',
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'yooyland-dev',
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'yooyland-dev.firebaseapp.com',
    EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: 'yooyland-dev.appspot.com',
    EXPO_PUBLIC_FIREBASE_API_KEY: 'AIzaSyCjsqHT9VUwjfHbkOgE1APt_CeOcTCCHJk',
    EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '123456789',
    EXPO_PUBLIC_FIREBASE_APP_ID: '1:123456789:web:abcdef123456',
    EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID: 'G-XXXXXXXXXX',
  },
  staging: {
    EXPO_PUBLIC_ENVIRONMENT: 'staging',
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'yooyland-stg',
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'yooyland-stg.firebaseapp.com',
    EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: 'yooyland-stg.appspot.com',
    EXPO_PUBLIC_FIREBASE_API_KEY: 'AIzaSyCjsqHT9VUwjfHbkOgE1APt_CeOcTCCHJk',
    EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '123456789',
    EXPO_PUBLIC_FIREBASE_APP_ID: '1:123456789:web:abcdef123456',
    EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID: 'G-XXXXXXXXXX',
  },
  production: {
    EXPO_PUBLIC_ENVIRONMENT: 'production',
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'yooyland-prod',
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'yooyland-prod.firebaseapp.com',
    EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: 'yooyland-prod.appspot.com',
    EXPO_PUBLIC_FIREBASE_API_KEY: 'AIzaSyCjsqHT9VUwjfHbkOgE1APt_CeOcTCCHJk',
    EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '123456789',
    EXPO_PUBLIC_FIREBASE_APP_ID: '1:123456789:web:abcdef123456',
    EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID: 'G-XXXXXXXXXX',
  },
};

const targetEnv = process.argv[2] || 'development';

if (!environments[targetEnv]) {
  console.error(`❌ Invalid environment: ${targetEnv}`);
  console.log('Available environments: development, staging, production');
  process.exit(1);
}

const envConfig = environments[targetEnv];
const envContent = Object.entries(envConfig)
  .map(([key, value]) => `${key}=${value}`)
  .join('\n');

const envPath = path.join(process.cwd(), '.env');
fs.writeFileSync(envPath, envContent);

console.log(`✅ Environment set to: ${targetEnv}`);
console.log(`📁 .env file updated with ${targetEnv} configuration`);
console.log(`🔥 Firebase Project: ${envConfig.EXPO_PUBLIC_FIREBASE_PROJECT_ID}`);





