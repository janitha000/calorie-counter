'use client'

import { Search, Camera, Loader2, Heart, X } from 'lucide-react'
import { useRef, useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

export function FoodInput() {
  const fileInputRef = useRef(null)
  const [textInput, setTextInput] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [mealType, setMealType] = useState('snack')
  const [templates, setTemplates] = useState([])

  const router = useRouter()

  useEffect(() => {
    // Fetch templates on load
    fetch('/api/saved-meals')
      .then(res => res.json())
      .then(data => {
        if (data.templates) setTemplates(data.templates)
      })
      .catch(console.error)

    // Auto-select meal type based on time (7-9 AM breakfast, 11-2 PM lunch, 6-9 PM dinner, else snack)
    const now = new Date()
    const totalMinutes = now.getHours() * 60 + now.getMinutes()
    if (totalMinutes >= 7 * 60 && totalMinutes <= 9 * 60) setMealType('breakfast')
    else if (totalMinutes >= 11 * 60 && totalMinutes <= 14 * 60) setMealType('lunch')
    else if (totalMinutes >= 18 * 60 && totalMinutes <= 21 * 60) setMealType('dinner')
    else setMealType('snack')
  }, [])

  const handleCameraClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIsProcessing(true)
    try {
      const formData = new FormData()
      formData.append('image', file)
      
      const res = await fetch('/api/analyze-image', {
        method: 'POST',
        body: formData,
      })
      
      if (!res.ok) throw new Error("Failed to analyze image")
      const aiData = await res.json()

      await fetch('/api/meals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...aiData, type: mealType })
      })

      router.refresh()
    } catch (error) {
      console.error(error)
      alert("Something went wrong. Please try again.")
    } finally {
      setIsProcessing(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!textInput.trim()) return
    
    setIsProcessing(true)
    try {
      const res = await fetch('/api/analyze-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: textInput, type: 'food' })
      })

      if (!res.ok) throw new Error("Failed to analyze text")
      const aiData = await res.json()

      await fetch('/api/meals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...aiData, type: mealType })
      })

      setTextInput('')
      router.refresh()
    } catch (error) {
      console.error(error)
      alert("Something went wrong. Please try again.")
    } finally {
      setIsProcessing(false)
    }
  }

  const handleUseTemplate = async (template) => {
    setIsProcessing(true)
    try {
      await fetch('/api/meals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...template, type: mealType })
      })
      router.refresh()
    } catch (error) {
      console.error(error)
      alert("Failed to log template.")
    } finally {
      setIsProcessing(false)
    }
  }

  const handleDeleteTemplate = async (e, id) => {
    e.stopPropagation()
    if (!confirm("Remove this template?")) return

    // Optimistic UI update
    setTemplates(prev => prev.filter(t => t.id !== id))
    
    try {
      await fetch(`/api/saved-meals/${id}`, { method: 'DELETE' })
    } catch (error) {
      console.error(error)
      alert("Failed to delete template.")
    }
  }

  return (
    <div className="bg-white rounded-[1.5rem] p-3 shadow-lg shadow-gray-100/50 border border-gray-100 flex flex-col gap-3 relative z-30">
      
      {/* Meal Type Selector */}
      <div className="flex gap-2">
        {['breakfast', 'lunch', 'dinner', 'snack'].map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setMealType(type)}
            className={`flex-1 py-1.5 text-[11px] font-bold uppercase tracking-wider rounded-xl transition-all ${
              mealType === type ? 'bg-gray-900 text-white shadow-md' : 'bg-gray-50 text-gray-400 hover:bg-gray-200'
            }`}
          >
            {type}
          </button>
        ))}
      </div>

      {/* Input Area */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <div className="flex-1 flex items-center gap-2 bg-gray-50 rounded-2xl p-2 px-4 border border-gray-100">
          <Search className="w-4 h-4 text-gray-400" />
          <input 
            type="text" 
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder="Describe your food..." 
            className="bg-transparent border-none outline-none w-full text-[14px] text-gray-900 placeholder:text-gray-400 font-medium"
            disabled={isProcessing}
          />
        </div>
        
        <input 
          type="file" 
          accept="image/*" 
          capture="environment" 
          ref={fileInputRef}
          onChange={handleFileChange}
          className="hidden" 
        />

        <button 
          type="button"
          onClick={handleCameraClick}
          disabled={isProcessing}
          className="w-10 h-10 bg-green-50 text-green-600 rounded-xl flex items-center justify-center hover:bg-green-100 transition-colors flex-shrink-0 border border-green-100/50"
        >
          <Camera className="w-[18px] h-[18px] stroke-[2.5px]" />
        </button>

        <button 
          type="submit"
          disabled={isProcessing || !textInput.trim()}
          className="bg-gray-900 text-white px-5 py-0 rounded-xl flex items-center justify-center h-10 font-bold text-[14px] hover:bg-gray-800 transition-colors disabled:opacity-50 flex-shrink-0"
        >
          {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : "Log"}
        </button>
      </form>

      {/* Templates Row */}
      {templates.length > 0 && (
        <div className="pt-2 border-t border-gray-50 flex gap-2 overflow-x-auto pb-1 hide-scrollbar">
          {templates.map(t => (
            <div
              key={t.id}
              onClick={() => handleUseTemplate(t)}
              className={`whitespace-nowrap pl-3 pr-2 py-1.5 bg-pink-50 hover:bg-pink-100 rounded-xl flex items-center gap-2 flex-shrink-0 cursor-pointer transition-colors ${isProcessing ? 'opacity-50 pointer-events-none' : ''}`}
              title={`Log ${t.name} (${t.calories} kcal)`}
            >
              <span className="text-[11px] font-bold text-pink-600 flex items-center gap-1">
                <Heart className="w-3 h-3 fill-pink-500" /> {t.name}
              </span>
              <button 
                onClick={(e) => handleDeleteTemplate(e, t.id)}
                className="w-4 h-4 flex items-center justify-center rounded-full hover:bg-pink-200 text-pink-400 hover:text-pink-600 transition-colors"
                title="Remove Template"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Basic style to hide scrollbar for templates row */}
      <style jsx>{`
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .hide-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}</style>
    </div>
  )
}
