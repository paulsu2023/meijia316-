import React, { useState } from 'react';
import { GeneratedImage } from '../types';

interface Props {
  currentImage: GeneratedImage | null;
  history: GeneratedImage[];
  onSelect: (img: GeneratedImage) => void;
  onRegenerate: () => void;
  onEdit: (img: GeneratedImage) => void; // New prop
  loading: boolean;
}

const ResultGallery: React.FC<Props> = ({ currentImage, history, onSelect, onRegenerate, onEdit, loading }) => {
  const [isZoomed, setIsZoomed] = useState(false);

  if (!currentImage && !loading) return null;

  return (
    <div className="w-full space-y-8 animate-fade-in-up">
      {/* Main Display */}
      <div className="relative bg-black/40 rounded-2xl border border-white/10 overflow-hidden shadow-2xl shadow-purple-900/20">
        {loading ? (
          <div className="aspect-[3/4] flex flex-col items-center justify-center text-center p-8">
             <div className="w-16 h-16 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mb-4"></div>
             <p className="text-purple-200 text-lg font-light">正在生成高定宣传图...</p>
             <p className="text-gray-500 text-sm mt-2">包含 AI 智能质检与自动修正过程，请稍候</p>
          </div>
        ) : currentImage ? (
          <div className="relative group">
            <div className={`transition-all duration-300 ${isZoomed ? 'fixed inset-0 z-50 bg-black/90 p-10 flex items-center justify-center' : 'aspect-[3/4]'}`}>
              <img 
                src={currentImage.url} 
                alt="生成的美甲效果图" 
                className={`object-contain ${isZoomed ? 'max-h-full max-w-full cursor-zoom-out' : 'w-full h-full cursor-zoom-in'}`}
                onClick={() => setIsZoomed(!isZoomed)}
              />
               {isZoomed && (
                <button 
                  onClick={(e) => { e.stopPropagation(); setIsZoomed(false); }}
                  className="absolute top-4 right-4 text-white hover:text-gray-300"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
            
            {!isZoomed && (
              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-4 translate-y-2 group-hover:translate-y-0 transition-transform">
                 <div className="flex justify-between items-center">
                    <div className="flex items-center gap-3">
                       {/* Resolution Badge */}
                       <span className="text-xs font-mono text-purple-400 border border-purple-400/30 px-2 py-0.5 rounded">
                         {currentImage.resolution}
                       </span>
                       
                       {/* Verification Info - Moved here for cleaner UI */}
                       {currentImage.verification && (
                         <div className="group/score relative">
                             <div className={`flex items-center gap-1.5 text-xs px-2 py-0.5 rounded border cursor-help ${
                                currentImage.verification.score >= 80 
                                  ? 'border-green-500/30 text-green-300 bg-green-500/10' 
                                  : 'border-yellow-500/30 text-yellow-300 bg-yellow-500/10'
                             }`}>
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>
                                <span>评分: {currentImage.verification.score}</span>
                             </div>
                             {/* Tooltip */}
                             <div className="absolute bottom-full left-0 mb-2 w-48 bg-black/90 text-gray-300 text-[10px] p-2 rounded border border-white/10 opacity-0 group-hover/score:opacity-100 transition-opacity pointer-events-none z-50">
                                {currentImage.verification.reason}
                             </div>
                         </div>
                       )}
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={(e) => { e.stopPropagation(); onEdit(currentImage); }}
                        className="p-2 bg-blue-600 rounded-full hover:bg-blue-700 text-white transition-colors flex items-center gap-1 px-4"
                        title="编辑/重绘"
                      >
                         <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                           <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                         </svg>
                         <span className="text-xs font-bold">精修</span>
                      </button>

                      <a 
                        href={currentImage.url} 
                        download={`nail-art-${currentImage.id}.png`}
                        className="p-2 bg-white/10 rounded-full hover:bg-white/20 text-white transition-colors"
                        title="下载无水印原图"
                      >
                         <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                      </a>
                      <button 
                        onClick={onRegenerate}
                        className="p-2 bg-purple-600 rounded-full hover:bg-purple-700 text-white transition-colors"
                        title="重新生成"
                      >
                         <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                          </svg>
                      </button>
                    </div>
                 </div>
              </div>
            )}
          </div>
        ) : null}
      </div>

      {/* History Ribbon */}
      {history.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm uppercase tracking-widest text-gray-500">生成记录</h3>
          <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide">
            {history.map((item) => (
              <div 
                key={item.id} 
                onClick={() => onSelect(item)}
                className={`flex-shrink-0 w-24 h-32 rounded-lg overflow-hidden cursor-pointer border-2 transition-all relative ${currentImage?.id === item.id ? 'border-purple-500 ring-2 ring-purple-500/20' : 'border-transparent opacity-60 hover:opacity-100'}`}
              >
                <img src={item.url} alt="历史记录" className="w-full h-full object-cover" />
                {item.verification && (
                   <div className={`absolute bottom-0 right-0 left-0 text-[9px] text-center text-white py-0.5 ${item.verification.score >= 80 ? 'bg-green-600/80' : 'bg-yellow-600/80'}`}>
                     评分: {item.verification.score}
                   </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ResultGallery;