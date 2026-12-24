import { createHash, timingSafeEqual } from 'node:crypto'
import type { NextApiRequest, NextApiResponse } from 'next'
import { GoogleGenerativeAI } from '@google/generative-ai'

const MAX_PROMPT_LENGTH = 2_000
const MAX_INPUT_LENGTH = 50_000

interface GenerateResponse {
  result?: string
  error?: string
}

function isSameCode(received: unknown, expected: string) {
  if (typeof received !== 'string') return false
  const hash = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(hash(received), hash(expected))
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<GenerateResponse>
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  // Sans code configuré, la route reste fermée : elle consomme un quota payant.
  const expectedCode = process.env.AI_ACCESS_CODE

  if (!expectedCode) {
    return res.status(503).json({ error: 'Fonction IA désactivée sur ce serveur' })
  }

  const { prompt, inputText, accessCode } = req.body ?? {}

  if (!isSameCode(accessCode, expectedCode)) {
    return res.status(401).json({ error: 'Code d\'accès invalide' })
  }

  const apiKey = process.env.GEMINI_API_KEY

  if (!apiKey) {
    return res.status(500).json({ error: 'API key not configured on server' })
  }

  if (typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ error: 'Veuillez entrer des instructions' })
  }

  if (typeof inputText !== 'string' || !inputText.trim()) {
    return res.status(400).json({ error: 'Veuillez d\'abord entrer du texte dans l\'Input 1' })
  }

  if (prompt.length > MAX_PROMPT_LENGTH || inputText.length > MAX_INPUT_LENGTH) {
    return res.status(413).json({
      error: `Texte trop long (maximum ${MAX_PROMPT_LENGTH} caractères d'instructions et ${MAX_INPUT_LENGTH} de texte)`,
    })
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({ model: 'gemini-3.6-flash' })

    const systemPrompt = `Voici des instructions, tu es un agent qui relit et améliore des textes en suivant les instructions sans prendre de liberté.

INSTRUCTIONS À SUIVRE EXACTEMENT:
${prompt}

TEXTE À MODIFIER:
${inputText}

RÈGLES STRICTES:
- INTERDIT: Pas de phrases d'introduction ou de conclusion
- Renvoie UNIQUEMENT le texte modifié
- Suis les instructions exactement sans prendre de liberté`

    const result = await model.generateContent(systemPrompt)
    const response = await result.response
    const text = response.text()

    return res.status(200).json({ result: text })
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Erreur inconnue'
    return res.status(500).json({ error: `Erreur API: ${errorMessage}` })
  }
}
