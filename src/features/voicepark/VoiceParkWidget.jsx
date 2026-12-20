import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getQuickCommands, processVoiceCommand } from './voiceCommands'
import './VoiceParkWidget.css'

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

function VoiceParkWidget({ locations = [], reservations = [] }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [language, setLanguage] = useState('en-IN')
  const [listening, setListening] = useState(false)
  const [inputText, setInputText] = useState('')
  const [lastTranscript, setLastTranscript] = useState('')
  const [result, setResult] = useState(null)
  const [speechError, setSpeechError] = useState('')

  const recognitionRef = useRef(null)
  const speechSupported = useMemo(
    () => Boolean(getSpeechRecognitionCtor()),
    []
  )
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop()
        } catch {
          // ignore stop errors on unmount
        }
      }
      if (ttsSupported) {
        window.speechSynthesis.cancel()
      }
    }
  }, [ttsSupported])

  const speakResponse = (text, lang) => {
    if (!ttsSupported) return
    try {
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = lang
      utterance.rate = 0.98
      window.speechSynthesis.speak(utterance)
    } catch {
      // ignore synthesis failure silently; text answer is always visible
    }
  }

  const runCommand = (text, shouldSpeak = false) => {
    setLastTranscript(text)
    setSpeechError('')
    const nextResult = processVoiceCommand(text, {
      locations,
      reservations,
      language
    })
    setResult(nextResult)
    if (shouldSpeak) {
      speakResponse(nextResult.response, language)
    }
  }

  const startListening = () => {
    const SpeechRecognition = getSpeechRecognitionCtor()
    if (!SpeechRecognition) {
      setSpeechError(
        language === 'te-IN'
          ? 'ఈ బ్రౌజర్‌లో వాయిస్ ఇన్‌పుట్ సపోర్ట్ లేదు. క్రింది టెక్స్ట్ బాక్స్ వాడండి.'
          : 'Voice recognition is not supported in this browser. Use the quick buttons or text input below.'
      )
      return
    }

    setSpeechError('')
    try {
      const recognition = new SpeechRecognition()
      recognition.lang = language
      recognition.interimResults = false
      recognition.maxAlternatives = 1

      recognition.onstart = () => setListening(true)
      recognition.onerror = (event) => {
        setListening(false)
        setSpeechError(
          event.error === 'not-allowed'
            ? 'Microphone permission was denied. You can still type commands below.'
            : `Voice input error (${event.error}). Try typing your command below.`
        )
      }
      recognition.onend = () => setListening(false)
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || ''
        runCommand(transcript, true)
      }

      recognitionRef.current = recognition
      recognition.start()
    } catch (error) {
      setListening(false)
      setSpeechError(
        error?.message || 'Unable to start browser voice recognition.'
      )
    }
  }

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // ignore
      }
    }
    setListening(false)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (!inputText.trim()) return
    runCommand(inputText, false)
    setInputText('')
  }

  const quickCommands = getQuickCommands(language)

  return (
    <div className="voicepark-container">
      {open && (
        <section
          className="voicepark-panel"
          role="dialog"
          aria-label="VoicePark bilingual parking assistant"
        >
          <header className="voicepark-header">
            <div>
              <strong>🎙️ VoicePark Assistant</strong>
              <small>English &amp; Telugu · Browser Speech API</small>
            </div>
            <button
              type="button"
              className="voicepark-close"
              onClick={() => setOpen(false)}
              aria-label="Close VoicePark"
            >
              ✕
            </button>
          </header>

          <div className="voicepark-lang-toggle" role="group" aria-label="Language selector">
            <button
              type="button"
              className={language === 'en-IN' ? 'active' : ''}
              onClick={() => setLanguage('en-IN')}
            >
              English
            </button>
            <button
              type="button"
              className={language === 'te-IN' ? 'active' : ''}
              onClick={() => setLanguage('te-IN')}
            >
              తెలుగు (Telugu)
            </button>
          </div>

          <div className="voicepark-mic-row">
            <button
              type="button"
              className={`voicepark-mic-btn ${listening ? 'listening' : ''}`}
              disabled={!speechSupported && !listening}
              onClick={listening ? stopListening : startListening}
            >
              {listening
                ? language === 'te-IN'
                  ? '⏹ ఆపండి (వింటున్నాను...)'
                  : '⏹ Stop Listening...'
                : language === 'te-IN'
                  ? '🎤 మాట్లాడండి'
                  : '🎤 Start Voice Command'}
            </button>
          </div>

          {!speechSupported && (
            <p className="voicepark-notice">
              Browser SpeechRecognition is unavailable here — quick buttons and
              typed commands work fully without paid voice APIs.
            </p>
          )}

          {speechError && (
            <p className="voicepark-error" role="alert">
              {speechError}
            </p>
          )}

          <div className="voicepark-quick-grid">
            {quickCommands.map((item) => (
              <button
                type="button"
                key={item.label}
                className="voicepark-chip"
                onClick={() => runCommand(item.command, false)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <form className="voicepark-form" onSubmit={handleSubmit}>
            <input
              type="text"
              aria-label="Type a VoicePark command"
              placeholder={
                language === 'te-IN'
                  ? 'ఇక్కడ టైప్ చేయండి...'
                  : 'Ask: "Find available parking"'
              }
              value={inputText}
              onChange={(event) => setInputText(event.target.value)}
            />
            <button type="submit">Ask</button>
          </form>

          {result && (
            <div className="voicepark-response" role="status">
              {lastTranscript && (
                <small className="voicepark-transcript">
                  You: &ldquo;{lastTranscript}&rdquo;
                </small>
              )}
              <p>{result.response}</p>
              <div className="voicepark-response-actions">
                {ttsSupported && (
                  <button
                    type="button"
                    className="voicepark-speak-btn"
                    onClick={() => speakResponse(result.response, language)}
                  >
                    🔊 Read aloud
                  </button>
                )}
                {result.actionRoute && (
                  <button
                    type="button"
                    className="voicepark-go-btn"
                    onClick={() => {
                      navigate(result.actionRoute)
                      setOpen(false)
                    }}
                  >
                    {result.actionLabel || 'Open'} →
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <button
        type="button"
        className="voicepark-fab"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Open VoicePark assistant"
      >
        <span aria-hidden="true">🎙️</span>
        <span>VoicePark</span>
      </button>
    </div>
  )
}

export default VoiceParkWidget
