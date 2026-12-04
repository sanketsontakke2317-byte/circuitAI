import React from 'react';
import {
  Cpu,
  Sparkles,
  Layers,
  Activity,
  BarChart3,
  ArrowRight,
  Zap,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';

interface LandingPageProps {
  onGetStarted: () => void;
  onLoginClick: () => void;
  isAuthenticated: boolean;
}

const LandingPage: React.FC<LandingPageProps> = ({
  onGetStarted,
  onLoginClick,
  isAuthenticated,
}) => {
  const scrollToFeatures = () => {
    document.getElementById('features-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const features = [
    {
      icon: <Sparkles className="w-5 h-5 text-blue-600" />,
      title: 'AI Circuit Generation',
      description:
        'Describe any circuit in plain English and automatically generate connected schematics with validated components and wiring.',
    },
    {
      icon: <Layers className="w-5 h-5 text-blue-600" />,
      title: 'Component Library',
      description:
        'Access 60+ electronic components including resistors, capacitors, diodes, BJTs, MOSFETs, op-amps, 555 timers, and logic gates.',
    },
    {
      icon: <Activity className="w-5 h-5 text-blue-600" />,
      title: 'Circuit Simulation',
      description:
        'Run real-time Modified Nodal Analysis (MNA) for DC, AC, and transient responses with interactive oscilloscope waveforms.',
    },
    {
      icon: <BarChart3 className="w-5 h-5 text-blue-600" />,
      title: 'Circuit Analysis',
      description:
        'Inspect node voltages, branch currents, power dissipation, step-by-step equations, and AI explanations.',
    },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col font-sans overflow-y-auto">
      {/* Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center shadow-sm shadow-blue-600/20">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="text-base font-bold text-slate-900 tracking-tight">CircuitAI</span>
              <span className="hidden sm:block text-[10px] text-slate-400 leading-none">
                Design • Simulate • Understand
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center space-x-8 text-sm font-medium text-slate-600">
            <button onClick={scrollToFeatures} className="hover:text-blue-600 transition-colors">
              Features
            </button>
            <a href="#workflow-section" className="hover:text-blue-600 transition-colors">
              How It Works
            </a>
            <a href="#about-section" className="hover:text-blue-600 transition-colors">
              About
            </a>
          </nav>

          <div className="flex items-center space-x-3">
            {!isAuthenticated && (
              <button
                onClick={onLoginClick}
                className="px-4 py-2 text-sm font-semibold text-slate-700 hover:text-blue-600 transition-colors"
              >
                Login
              </button>
            )}
            <button
              onClick={onGetStarted}
              className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-sm shadow-blue-600/20 transition-all flex items-center"
            >
              {isAuthenticated ? 'Open Workspace' : 'Get Started'}
              <ArrowRight className="w-4 h-4 ml-1.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50/70 via-white to-white pt-16 pb-20 sm:pt-24 sm:pb-28">
        <div
          className="absolute inset-0 opacity-40 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 text-center lg:text-left">
              <div className="inline-flex items-center px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold mb-6">
                <Zap className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
                AI-Powered Electronic Circuit Laboratory
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
                Design, Simulate &amp; Understand Electronic Circuits with{' '}
                <span className="text-blue-600">AI</span>
              </h1>

              <p className="mt-5 text-base sm:text-lg text-slate-600 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
                CircuitAI is an interactive prompt-based circuit design and simulation platform.
                Generate schematics from natural language, explore a rich electronic component
                library, run MNA simulations, and learn with step-by-step calculations.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3.5">
                <button
                  onClick={onGetStarted}
                  className="w-full sm:w-auto px-7 py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl shadow-md shadow-blue-600/20 transition-all flex items-center justify-center text-sm"
                >
                  Get Started
                  <ArrowRight className="w-4 h-4 ml-2" />
                </button>
                <button
                  onClick={scrollToFeatures}
                  className="w-full sm:w-auto px-7 py-3.5 bg-white hover:bg-slate-50 text-slate-700 font-semibold rounded-xl border border-slate-200 shadow-sm transition-all text-sm"
                >
                  Explore Features
                </button>
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-center lg:justify-start gap-5 text-xs text-slate-500 font-medium">
                <span className="flex items-center">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 mr-1.5" /> 100+ Circuit Templates
                </span>
                <span className="flex items-center">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 mr-1.5" /> Real-Time MNA Solver
                </span>
                <span className="flex items-center">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 mr-1.5" /> SPICE &amp; CSV Export
                </span>
              </div>
            </div>

            {/* Tech / Schematic Preview Card */}
            <div className="lg:col-span-5">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xl shadow-blue-900/5 p-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center space-x-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    <span className="ml-2 text-xs font-semibold text-slate-500">
                      CircuitAI Studio
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Validated • 5.00V
                  </span>
                </div>

                <div className="mt-4 bg-slate-50 rounded-xl border border-slate-100 p-4">
                  <div className="text-[11px] font-medium text-blue-600 mb-2 flex items-center">
                    <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                    Prompt: &ldquo;12V voltage divider giving 5V output&rdquo;
                  </div>
                  <svg viewBox="0 0 320 130" className="w-full h-32">
                    <line x1="40" y1="30" x2="120" y2="30" stroke="#1e293b" strokeWidth="2" />
                    <line x1="180" y1="30" x2="240" y2="30" stroke="#1e293b" strokeWidth="2" />
                    <line x1="240" y1="30" x2="240" y2="55" stroke="#1e293b" strokeWidth="2" />
                    <line x1="240" y1="95" x2="240" y2="115" stroke="#1e293b" strokeWidth="2" />
                    <line x1="40" y1="30" x2="40" y2="52" stroke="#1e293b" strokeWidth="2" />
                    <line x1="40" y1="78" x2="40" y2="115" stroke="#1e293b" strokeWidth="2" />
                    <line x1="40" y1="115" x2="240" y2="115" stroke="#1e293b" strokeWidth="2" />
                    <line x1="25" y1="52" x2="55" y2="52" stroke="#2563eb" strokeWidth="2.5" />
                    <line x1="33" y1="62" x2="47" y2="62" stroke="#2563eb" strokeWidth="3" />
                    <text x="12" y="45" fontSize="10" fill="#334155" fontWeight="bold">12V</text>
                    <path
                      d="M120 30 H128 L132 22 L140 38 L148 22 L156 38 L164 22 L172 38 L176 30 H180"
                      fill="none"
                      stroke="#0f172a"
                      strokeWidth="2"
                    />
                    <text x="136" y="16" fontSize="10" fill="#334155" fontWeight="bold">R1 10kΩ</text>
                    <path
                      d="M240 55 V60 L248 64 L232 70 L248 76 L232 82 L248 88 L240 92 V95"
                      fill="none"
                      stroke="#0f172a"
                      strokeWidth="2"
                    />
                    <text x="255" y="78" fontSize="10" fill="#334155" fontWeight="bold">R2 7.14kΩ</text>
                    <circle cx="240" cy="30" r="4" fill="#2563eb" />
                    <text x="252" y="34" fontSize="10" fill="#2563eb" fontWeight="bold">Vout = 5.00V</text>
                  </svg>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
                  <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-100">
                    <div className="text-[10px] text-slate-500">Vout</div>
                    <div className="text-xs font-bold text-blue-700">5.00 V</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-500">Current</div>
                    <div className="text-xs font-bold text-slate-800">0.70 mA</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-500">Power</div>
                    <div className="text-xs font-bold text-slate-800">8.40 mW</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features-section" className="py-16 sm:py-20 bg-white border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
              Everything You Need for Circuit Design &amp; Learning
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600">
              Built for engineering students, hobbyists, and educators to go from idea to verified
              simulation in seconds.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((feat) => (
              <div
                key={feat.title}
                className="p-6 rounded-2xl border border-slate-200 bg-white hover:border-blue-300 hover:shadow-lg hover:shadow-blue-900/5 transition-all"
              >
                <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center mb-4">
                  {feat.icon}
                </div>
                <h3 className="text-base font-bold text-slate-900 mb-2">{feat.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{feat.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Workflow Section */}
      <section id="workflow-section" className="py-16 bg-slate-50 border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10">
            <h2 className="text-2xl font-bold text-slate-900">How CircuitAI Works</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                step: '01',
                title: 'Describe or Drag Components',
                desc: 'Enter a circuit prompt in the AI bar or drag parts from the component library onto the schematic grid.',
              },
              {
                step: '02',
                title: 'Validate & Simulate',
                desc: 'Automatic Electrical Rule Checking (ERC) verifies connections before the MNA solver computes voltages and currents.',
              },
              {
                step: '03',
                title: 'Analyze & Export',
                desc: 'Review waveforms, step-by-step equations, AI explanations, or export to SPICE netlist, SVG, PNG, and CSV.',
              },
            ].map((item) => (
              <div key={item.step} className="bg-white p-6 rounded-2xl border border-slate-200">
                <span className="text-xs font-extrabold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full">
                  STEP {item.step}
                </span>
                <h3 className="mt-4 text-base font-bold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="about-section" className="mt-auto bg-white border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2">
            <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center">
              <Cpu className="w-4 h-4 text-white" />
            </div>
            <span className="text-sm font-bold text-slate-800">CircuitAI</span>
            <span className="text-xs text-slate-400">• Interactive Electronic Circuit Lab</span>
          </div>

          <div className="flex items-center space-x-4 text-xs text-slate-500">
            <span className="flex items-center">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600 mr-1" /> Secure Local Auth
            </span>
            <span>React + Vite + TypeScript + MNA</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
