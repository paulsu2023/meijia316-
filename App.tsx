import React, { useState, useEffect } from 'react';
import { AppState, Resolution, NailAnalysis, GeneratedImage, ReplacementRequest } from './types';
import { analyzeNails, analyzeHandModel, generatePromotionalImage } from './services/geminiService';
import ImageUploader from './components/ImageUploader';
import AnalysisView from './components/AnalysisView';
import ResultGallery from './components/ResultGallery';
import ImageEditor from './components/ImageEditor';

const App: React.FC = () => {
  const [hasApiKey, setHasApiKey] = useState(false);
  const [state, setState] = useState<AppState>({
    step: 'config',
    apiConfig: { apiKey: '', apiFormat: 'gemini', baseUrl: '' },
    analysisModel: 'gemini-3.0-pro',
    generationModel: 'gemini-3.0-pro',
    aspectRatio: '3:4',
    productImages: [],
    modelImage: null,
    userPrompt: '',
    resolution: Resolution.R1K,
    analysisResult: null,
    modelAnalysisResult: null,
    currentResult: null,
    imageToEdit: null,
    history: [],
    error: null,
  });

  useEffect(() => {
    const checkKey = async () => {};
    checkKey();
  }, []);

  const handleSelectKey = async () => {};

  const handleError = (err: any) => {
    console.error(err);
    const msg = err.message || JSON.stringify(err);
    
    // Check for specific permission or not found errors to reset key
    if (
      msg.includes("403") || 
      msg.includes("Permission denied") || 
      msg.includes("Requested entity was not found")
    ) {
      setState(prev => ({ ...prev, step: 'config' }));
      return "API Key 权限不足或无效。请重新选择一个付费项目的 API Key。";
    }
    
    return "操作失败，请重试。" + (typeof msg === 'string' ? msg : '');
  };

  const handleProductUpload = (files: File[]) => {
    setState(prev => ({ ...prev, productImages: files, error: null }));
  };

  const handleModelUpload = (files: File[]) => {
    setState(prev => ({ ...prev, modelImage: files[0] || null }));
  };

  const startAnalysis = async () => {
    if (state.productImages.length === 0) {
      setState(prev => ({ ...prev, error: "请至少上传一张穿戴甲产品图片" }));
      return;
    }

    setState(prev => ({ ...prev, step: 'analyzing', error: null }));
    
    try {
      // Analyze Product
      const productAnalysisPromise = analyzeNails(state.productImages, state.apiConfig, state.analysisModel);
      
      // Analyze Model (if exists)
      const modelAnalysisPromise = state.modelImage 
        ? analyzeHandModel(state.modelImage, state.apiConfig, state.analysisModel) 
        : Promise.resolve(null);

      const [productResult, modelResult] = await Promise.all([productAnalysisPromise, modelAnalysisPromise]);

      setState(prev => ({ 
        ...prev, 
        step: 'confirm', 
        analysisResult: productResult,
        modelAnalysisResult: modelResult
      }));
    } catch (err) {
      const errorMsg = handleError(err);
      setState(prev => ({ 
        ...prev, 
        step: 'upload', 
        error: "识别失败: " + errorMsg 
      }));
    }
  };

  // Independent Re-analysis for Product
  const handleReanalyzeProduct = async () => {
    if (state.productImages.length === 0) return;
    try {
      const result = await analyzeNails(state.productImages, state.apiConfig, state.analysisModel);
      setState(prev => ({ ...prev, analysisResult: result }));
    } catch (err) {
      const msg = handleError(err);
      setState(prev => ({ ...prev, error: "产品重识别失败: " + msg }));
    }
  };

  // Independent Re-analysis for Model
  const handleReanalyzeModel = async () => {
    if (!state.modelImage) return;
    try {
      const result = await analyzeHandModel(state.modelImage, state.apiConfig, state.analysisModel);
      setState(prev => ({ ...prev, modelAnalysisResult: result }));
    } catch (err) {
      const msg = handleError(err);
      setState(prev => ({ ...prev, error: "模特重识别失败: " + msg }));
    }
  };

  // Callback after user confirms both Product and Model analysis in AnalysisView
  const handleConfirmAnalysis = (confirmedProduct: NailAnalysis, confirmedModel: NailAnalysis | null) => {
      setState(prev => ({ 
          ...prev, 
          analysisResult: confirmedProduct,
          modelAnalysisResult: confirmedModel
      }));
      // Proceed to generation immediately
      handleGenerate(confirmedProduct, undefined, undefined, [], confirmedModel);
  };

  const handleGenerate = async (
      editedAnalysis?: NailAnalysis, 
      editBaseImage: File | null = null, 
      editPrompt: string = "",
      replacements: ReplacementRequest[] = [],
      editedModelAnalysis?: NailAnalysis | null 
  ) => {
    // Use the passed analysis OR the one in state
    const analysisToUse = editedAnalysis || state.analysisResult;
    const modelAnalysisToUse = editedModelAnalysis !== undefined ? editedModelAnalysis : state.modelAnalysisResult;

    if (!analysisToUse) return;

    // Determine the prompt to use. If editing, prefer the editPrompt.
    const promptToUse = editBaseImage ? editPrompt : state.userPrompt;

    setState(prev => ({ 
      ...prev, 
      step: 'generating', 
      error: null,
      imageToEdit: null // Close editor if open
    }));

    try {
      const result = await generatePromotionalImage(
        state.productImages,
        state.modelImage,
        analysisToUse,
        promptToUse,
        state.resolution,
        editBaseImage,
        replacements,
        modelAnalysisToUse, // Pass model analysis to generator
        state.apiConfig,
        state.generationModel,
        state.aspectRatio,
        state.analysisModel
      );

      const newImage: GeneratedImage = {
        id: Date.now().toString(),
        url: result.url,
        verification: result.verification, // Store verification data
        timestamp: Date.now(),
        prompt: promptToUse,
        resolution: state.resolution,
      };

      setState(prev => ({
        ...prev,
        step: 'result',
        currentResult: newImage,
        history: [newImage, ...prev.history]
      }));

    } catch (err) {
      const errorMsg = handleError(err);
      setState(prev => ({ 
        ...prev, 
        step: 'result', // Go back to result view on error so user doesn't lose everything
        error: "生成失败: " + errorMsg
      }));
    }
  };

  const handleStartOver = () => {
    // Reset state to upload step but keep history
    setState(prev => ({
      ...prev,
      step: 'upload',
      productImages: [],
      modelImage: null,
      analysisResult: null,
      modelAnalysisResult: null,
      currentResult: null,
      imageToEdit: null,
      error: null,
      // history remains unchanged
    }));
  };

  const openEditor = (img: GeneratedImage) => {
    setState(prev => ({ ...prev, imageToEdit: img }));
  };

  if (state.step === 'config') {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-8 text-center relative overflow-hidden">
        <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
          <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-purple-900/20 blur-[120px]"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-pink-900/20 blur-[120px]"></div>
        </div>
        
        <div className="relative z-10 bg-white/5 border border-white/10 p-10 rounded-3xl backdrop-blur-xl max-w-lg shadow-2xl space-y-4 text-left">
          <div className="w-16 h-16 bg-gradient-to-br from-purple-500 to-pink-500 rounded-2xl flex items-center justify-center text-white font-bold text-3xl mb-6 mx-auto shadow-lg shadow-purple-500/30">N</div>
          <h1 className="text-3xl font-light text-white mb-4 text-center">NailArt AI Config</h1>
          
          <div>
            <label className="block text-sm text-gray-400 mb-1">API Format</label>
            <select className="w-full bg-slate-800 border border-white/20 rounded p-2 text-white" value={state.apiConfig.apiFormat} onChange={e => setState(p => ({ ...p, apiConfig: { ...p.apiConfig, apiFormat: e.target.value as any } }))}>
               <option value="gemini">Gemini API</option>
               <option value="vertex">Google Vertex API</option>
            </select>
          </div>

          <div>
            <label className="block text-sm text-gray-400 mb-1">API Key *</label>
            <input type="password" placeholder="Enter your API Key" className="w-full bg-slate-800 border border-white/20 rounded p-2 text-white" value={state.apiConfig.apiKey} onChange={e => setState(p => ({ ...p, apiConfig: { ...p.apiConfig, apiKey: e.target.value } }))} />
          </div>

          <div>
            <label className="block text-sm text-gray-400 mb-1">Base URL (Optional)</label>
            <input type="text" placeholder="Custom endpoint URL" className="w-full bg-slate-800 border border-white/20 rounded p-2 text-white" value={state.apiConfig.baseUrl} onChange={e => setState(p => ({ ...p, apiConfig: { ...p.apiConfig, baseUrl: e.target.value } }))} />
          </div>

          <div>
            <label className="block text-sm text-gray-400 mb-1">Analysis Model</label>
            <select className="w-full bg-slate-800 border border-white/20 rounded p-2 text-white" value={state.analysisModel} onChange={e => setState(p => ({ ...p, analysisModel: e.target.value }))}>
               <option value="gemini-3.0-pro">Gemini 3.0 Pro (Latest)</option>
               <option value="gemini-2.5-pro">Gemini 2.5 Pro</option>
               <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
            </select>
          </div>

          <div>
            <label className="block text-sm text-gray-400 mb-1">Generation Model</label>
            <select className="w-full bg-slate-800 border border-white/20 rounded p-2 text-white" value={state.generationModel} onChange={e => setState(p => ({ ...p, generationModel: e.target.value }))}>
               <option value="gemini-3.0-pro">Gemini 3.0 Pro Image</option>
               <option value="gemini-3-pro-image-preview">Gemini 3 Pro Image (Preview)</option>
            </select>
          </div>

          <button 
            onClick={() => {
               if(!state.apiConfig.apiKey) {
                 alert("API Key is required");
                 return;
               }
               setState(p => ({ ...p, step: 'upload' }));
            }}
            className="w-full py-4 mt-4 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white font-bold hover:shadow-lg hover:shadow-purple-500/30 transition-all transform hover:-translate-y-1"
          >
            保存并开始
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 text-gray-100 font-sans selection:bg-purple-500/30">
      
      {/* Background Ambience */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-purple-900/20 blur-[120px]"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-pink-900/20 blur-[120px]"></div>
      </div>

      {/* Image Editor Modal */}
      {state.imageToEdit && (
        <ImageEditor 
          imageUrl={state.imageToEdit.url}
          sourceAnalysis={state.analysisResult} // Pass source analysis to editor
          apiConfig={state.apiConfig}
          analysisModel={state.analysisModel}
          onSave={(editedFile, prompt, replacements) => handleGenerate(undefined, editedFile, prompt, replacements)}
          onCancel={() => setState(prev => ({ ...prev, imageToEdit: null }))}
        />
      )}

      {/* Header */}
      <header className="relative z-10 border-b border-white/5 bg-slate-900/50 backdrop-blur-md sticky top-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
             <div className="w-8 h-8 bg-gradient-to-br from-purple-500 to-pink-500 rounded-lg flex items-center justify-center text-white font-bold text-lg">N</div>
             <span className="font-light text-xl tracking-wide text-white">NailArt <span className="font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-400">AI</span> Pro</span>
          </div>
          <nav className="hidden md:flex gap-6 text-sm text-gray-400">
             <button onClick={() => setState(p => ({ ...p, step: 'config' }))} className="hover:text-white cursor-pointer transition-colors">设置 (Config)</button>
          </nav>
        </div>
      </header>

      <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        
        {state.error && (
          <div className="mb-8 p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-200 text-sm flex items-center gap-2 animate-fade-in">
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
            <span>{state.error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          
          {/* LEFT COLUMN: Controls & Inputs */}
          <div className="lg:col-span-5 space-y-8">
            
            {/* Step 1: Upload */}
            <div className={`p-6 bg-white/5 border border-white/10 rounded-2xl transition-all duration-500 ${state.step !== 'upload' && state.step !== 'analyzing' ? 'opacity-50 grayscale' : 'opacity-100'}`}>
              <div className="flex items-center justify-between mb-6">
                 <div className="flex items-center gap-3">
                   <span className="flex items-center justify-center w-8 h-8 rounded-full bg-white/10 text-sm font-bold border border-white/10">1</span>
                   <h2 className="text-lg font-light text-white">上传素材</h2>
                 </div>
                 {state.step !== 'upload' && state.step !== 'analyzing' && (
                    <button onClick={handleStartOver} className="text-xs text-purple-400 hover:text-purple-300 underline">
                      上传新产品
                    </button>
                 )}
              </div>
              
              <div className="space-y-6">
                <ImageUploader 
                  label="穿戴甲产品图 (必须)" 
                  subLabel="支持1-4张，自动识别排列"
                  files={state.productImages}
                  onChange={handleProductUpload}
                  maxFiles={4}
                />
                
                <ImageUploader 
                  label="模特/手部参考图 (可选)"
                  subLabel="AI 将识别模特手指位置"
                  files={state.modelImage ? [state.modelImage] : []}
                  onChange={handleModelUpload}
                  maxFiles={1}
                />
              </div>

              {state.step === 'upload' && (
                <button 
                  onClick={startAnalysis}
                  disabled={state.productImages.length === 0}
                  className="mt-6 w-full py-3 bg-white text-slate-900 font-medium rounded-xl hover:bg-gray-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  开始智能识别 (产品 & 模特)
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5l7 7m0 0l-7 7m7-7H3"></path></svg>
                </button>
              )}

              {state.step === 'analyzing' && (
                <div className="mt-6 w-full py-3 bg-white/10 text-white font-medium rounded-xl flex items-center justify-center gap-3 cursor-wait">
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  正在同步分析产品与模特...
                </div>
              )}
            </div>

            {/* Step 2: Configuration (Visible only after analysis) */}
            {(state.step === 'confirm' || state.step === 'generating' || state.step === 'result') && (
              <div className="p-6 bg-white/5 border border-white/10 rounded-2xl animate-fade-in-up">
                 <div className="flex items-center gap-3 mb-6">
                   <span className="flex items-center justify-center w-8 h-8 rounded-full bg-white/10 text-sm font-bold border border-white/10">3</span>
                   <h2 className="text-lg font-light text-white">生成设置</h2>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">生成提示词 (可选)</label>
                    <textarea 
                      value={state.userPrompt}
                      onChange={(e) => setState(prev => ({ ...prev, userPrompt: e.target.value }))}
                      placeholder="例如：手持咖啡杯，午后阳光，复古滤镜..."
                      className="w-full bg-black/30 border border-white/10 rounded-xl p-3 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-purple-500/50 transition-colors h-24 resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-2">输出分辨率</label>
                    <div className="flex gap-2 mb-4">
                      {[Resolution.R1K, Resolution.R2K, Resolution.R4K].map((res) => (
                        <button
                          key={res}
                          onClick={() => setState(prev => ({ ...prev, resolution: res }))}
                          className={`flex-1 py-2 rounded-lg text-sm border transition-all ${state.resolution === res ? 'bg-purple-600 border-purple-500 text-white' : 'bg-transparent border-white/10 text-gray-400 hover:bg-white/5'}`}
                        >
                          {res}
                        </button>
                      ))}
                    </div>
                    
                    <label className="block text-sm font-medium text-gray-300 mb-2 mt-4">图片比例</label>
                    <div className="flex gap-2">
                      {['1:1', '3:4', '4:3', '16:9', '9:16'].map((ratio) => (
                        <button
                          key={ratio}
                          onClick={() => setState(prev => ({ ...prev, aspectRatio: ratio }))}
                          className={`flex-1 py-2 rounded-lg text-sm border transition-all ${state.aspectRatio === ratio ? 'bg-purple-600 border-purple-500 text-white' : 'bg-transparent border-white/10 text-gray-400 hover:bg-white/5'}`}
                        >
                          {ratio}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick Generate Button for Step Result */}
                  {(state.step === 'result' || state.step === 'generating') && (
                     <div className="pt-2 flex flex-col gap-3">
                       <button
                         onClick={() => handleGenerate()}
                         disabled={state.step === 'generating'}
                         className="w-full py-3 bg-gradient-to-r from-purple-600 to-pink-600 rounded-xl text-white font-medium hover:shadow-lg hover:shadow-purple-500/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                       >
                         {state.step === 'generating' ? '智能生成中...' : '生成新效果图'}
                         {state.step !== 'generating' && (
                           <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                           </svg>
                         )}
                       </button>

                       <button
                         onClick={handleStartOver}
                         className="w-full py-3 bg-white/5 hover:bg-white/10 rounded-xl text-gray-300 text-sm transition-colors border border-white/10"
                       >
                         重新开始 (上传新产品)
                       </button>
                     </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Results & Visualization */}
          <div className="lg:col-span-7">
             
             {/* Analysis Result State - Interactive Editor */}
             {state.step === 'confirm' && state.analysisResult && (
                <AnalysisView 
                  analysis={state.analysisResult}
                  modelAnalysis={state.modelAnalysisResult}
                  productImages={state.productImages}
                  modelImage={state.modelImage}
                  onConfirm={handleConfirmAnalysis}
                  onRetry={() => setState(prev => ({ ...prev, step: 'upload', analysisResult: null, modelAnalysisResult: null }))}
                  onReanalyzeModel={handleReanalyzeModel}
                  onReanalyzeProduct={handleReanalyzeProduct}
                />
             )}

             {/* Generation Result State */}
             {(state.step === 'generating' || state.step === 'result') && (
                <ResultGallery 
                  currentImage={state.currentResult}
                  history={state.history}
                  loading={state.step === 'generating'}
                  onSelect={(img) => setState(prev => ({ ...prev, currentResult: img }))}
                  onRegenerate={() => handleGenerate()}
                  onEdit={openEditor}
                />
             )}

             {/* Placeholder for Initial State */}
             {state.step === 'upload' && !state.analysisResult && (
               <div className="h-full min-h-[400px] flex flex-col items-center justify-center text-center p-8 border-2 border-dashed border-white/5 rounded-3xl bg-white/[0.02]">
                  <div className="w-20 h-20 bg-gradient-to-tr from-purple-500/20 to-pink-500/20 rounded-full flex items-center justify-center mb-6">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-purple-300/50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-light text-white mb-2">等待上传产品</h3>
                  <p className="text-gray-500 max-w-sm">
                    上传您的穿戴甲产品图片，AI 将自动识别甲片并匹配手指，生成逼真的模特试戴效果图。
                  </p>
                  <div className="mt-8 text-xs text-gray-500 bg-white/5 p-4 rounded-lg text-left max-w-sm">
                    <p className="font-semibold text-gray-400 mb-2">💡 识别规则提示：</p>
                    <ul className="list-disc pl-4 space-y-1">
                      <li>单排 5 个甲片：默认为 <strong>右手</strong> (拇指 → 小指)</li>
                      <li>上传模特图后：AI 将自动识别模特手指坐标，实现<span className="text-purple-400 font-bold">精准对应生成</span>。</li>
                    </ul>
                  </div>
               </div>
             )}
          </div>

        </div>
      </main>
    </div>
  );
};

export default App;