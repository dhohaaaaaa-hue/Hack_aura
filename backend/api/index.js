// Point d'entrée Vercel (fonction serverless) : l'application Express compilée par `npm run build`.
import { createApp } from '../dist/app.js'

export default createApp()
