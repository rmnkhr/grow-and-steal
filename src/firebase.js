import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyD0MO9oYaYUZ7fx6JE2JTzKXBn2qRfCFeg',
  authDomain: 'growandsteal.firebaseapp.com',
  projectId: 'growandsteal',
  storageBucket: 'growandsteal.firebasestorage.app',
  messagingSenderId: '241131570295',
  appId: '1:241131570295:web:d10b4ec17d8a7b083ab272',
  measurementId: 'G-85MJ4K45ZG',
}

const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)
export const googleProvider = new GoogleAuthProvider()
