
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ChevronRight, ChevronLeft, ScanLine, Layers, Scale, Tag, MessageSquare } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { store } from '../lib/dal/syncStore';

const TOUR_STORAGE_KEY = 'msi-guided-tour-completed';

interface TourStep {
  id: string;
  title: string;
  description: string;
  tier: string;
  tierColor: string;
  icon: React.ReactNode;
  path: string;
  highlight: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'scan',
    title: 'Scan',
    description: 'Photograph a card or look up a cert. Matches on this page are seeded demo data, with a match confidence you can confirm.',
    tier: 'Core',
    tierColor: 'text-slate-300',
    icon: <ScanLine size={24} className="text-brand-lime" />,
    path: '/scan-intake',
    highlight: 'Demo',
  },
  {
    id: 'collection',
    title: 'Collection',
    description: 'The book lives in this browser. A Collectr or Market Movers-style CSV can be mapped, previewed, and checked for duplicates before it is applied.',
    tier: 'Core',
    tierColor: 'text-slate-300',
    icon: <Layers size={24} className="text-brand-lime" />,
    path: '/collection',
    highlight: 'Demo',
  },
  {
    id: 'confidence',
    title: 'Value confidence',
    description: 'Confidence is 1 to 5 from the demo tape. The method is public. These are demo estimates, not a live Market Movers or Card Ladder price.',
    tier: 'Core',
    tierColor: 'text-slate-300',
    icon: <Scale size={24} className="text-brand-lime" />,
    path: '/how-we-price',
    highlight: 'Demo',
  },
  {
    id: 'deals',
    title: 'Deals',
    description: 'Demo asks sit next to the tape. A low-confidence ask is labeled. Nothing here is a live marketplace.',
    tier: 'Core',
    tierColor: 'text-slate-300',
    icon: <Tag size={24} className="text-brand-lime" />,
    path: '/deals',
    highlight: 'Demo',
  },
  {
    id: 'analyst',
    title: 'Analyst',
    description: 'Ask a sell question. The note cites the demo comps and the confidence score. It is not financial advice.',
    tier: 'Core',
    tierColor: 'text-slate-300',
    icon: <MessageSquare size={24} className="text-brand-lime" />,
    path: '/analyst',
    highlight: 'Demo',
  },
];

const GuidedTour: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;
    const completed = store.get<string>(TOUR_STORAGE_KEY, '');
    if (!completed) {
      const timer = setTimeout(() => setIsVisible(true), 1500);
      return () => clearTimeout(timer);
    }
  }, [user]);

  const completeTour = useCallback(() => {
    store.setLocalOnly(TOUR_STORAGE_KEY, 'true');
    setIsVisible(false);
  }, []);

  const handleNext = useCallback(() => {
    if (currentStep < TOUR_STEPS.length - 1) {
      const nextStep = currentStep + 1;
      setCurrentStep(nextStep);
      if (TOUR_STEPS[nextStep].path !== TOUR_STEPS[currentStep].path) {
        navigate(TOUR_STEPS[nextStep].path);
      }
    } else {
      completeTour();
    }
  }, [currentStep, navigate, completeTour]);

  const handlePrev = useCallback(() => {
    if (currentStep > 0) {
      const prevStep = currentStep - 1;
      setCurrentStep(prevStep);
      if (TOUR_STEPS[prevStep].path !== TOUR_STEPS[currentStep].path) {
        navigate(TOUR_STEPS[prevStep].path);
      }
    }
  }, [currentStep, navigate]);

  if (!isVisible) return null;

  const step = TOUR_STEPS[currentStep];
  const isLast = currentStep === TOUR_STEPS.length - 1;
  const progress = ((currentStep + 1) / TOUR_STEPS.length) * 100;

  return (
    <div className="fixed inset-0 z-250 pointer-events-none" role="dialog" aria-modal="true" aria-labelledby="guided-tour-title">
      {/* Dimmed overlay */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] pointer-events-auto" />

      {/* Tour card — centered at bottom */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 w-full max-w-lg pointer-events-auto">
        <div className="bg-brand-slate border border-slate-700 rounded-2xl shadow-2xl overflow-hidden mx-4">
          {/* Progress bar */}
          <div className="h-1 bg-brand-charcoal">
            <div
              className="h-full bg-brand-lime transition-all duration-500 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* Header */}
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-black uppercase tracking-widest text-brand-lime">
                Platform Tour
              </span>
              <span className="text-[9px] font-mono text-brand-muted">
                {currentStep + 1} / {TOUR_STEPS.length}
              </span>
            </div>
            <button
              onClick={completeTour}
              className="text-brand-muted hover:text-white transition-colors p-1"
              aria-label="Skip tour"
            >
              <X size={16} />
            </button>
          </div>

          {/* Content */}
          <div className="px-5 pb-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-brand-charcoal border border-slate-800 flex items-center justify-center shrink-0">
                {step.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <h3 id="guided-tour-title" className="text-sm font-bold text-white">{step.title}</h3>
                  <span className={`text-[8px] px-1.5 py-0.5 rounded-full font-bold uppercase ${
                    step.highlight === 'Industry-First' ? 'bg-red-500/10 text-red-400' :
                    step.highlight === 'Differentiated' ? 'bg-brand-lime/10 text-brand-lime' :
                    step.highlight === 'AI-Powered' ? 'bg-purple-500/10 text-purple-400' :
                    'bg-slate-700/50 text-slate-400'
                  }`}>
                    {step.highlight}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{step.description}</p>
              </div>
            </div>
          </div>

          {/* Step indicators */}
          <div className="flex items-center justify-center gap-1.5 pb-3">
            {TOUR_STEPS.map((_, i) => (
              <button
                key={i}
                onClick={() => {
                  setCurrentStep(i);
                  navigate(TOUR_STEPS[i].path);
                }}
                className={`w-2 h-2 rounded-full transition-all ${
                  i === currentStep ? 'bg-brand-lime w-6' :
                  i < currentStep ? 'bg-brand-lime/40' : 'bg-slate-700'
                }`}
                aria-label={`Go to step ${i + 1}`}
              />
            ))}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-800">
            <button
              onClick={completeTour}
              className="text-[10px] font-bold text-brand-muted hover:text-white uppercase tracking-widest transition-colors"
            >
              Skip Tour
            </button>
            <div className="flex items-center gap-2">
              {currentStep > 0 && (
                <button
                  onClick={handlePrev}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-bold text-slate-300 hover:text-white hover:bg-brand-charcoal uppercase tracking-widest transition-all"
                >
                  <ChevronLeft size={14} />
                  Back
                </button>
              )}
              <button
                onClick={handleNext}
                className="flex items-center gap-1 px-4 py-1.5 rounded-lg bg-brand-lime text-brand-charcoal text-[10px] font-black uppercase tracking-widest hover:bg-brand-lime/90 transition-all"
              >
                {isLast ? 'Done' : 'Next'}
                {!isLast && <ChevronRight size={14} />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GuidedTour;
