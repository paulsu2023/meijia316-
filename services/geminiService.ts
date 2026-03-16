import { GoogleGenAI, Type, GenerateContentResponse } from "@google/genai";
import { NailAnalysis, Resolution, VerificationResult, NailItem, ReplacementRequest, ApiConfig } from "../types";

export const getGenAIClient = (config: ApiConfig) => {
  const options: any = { apiKey: config.apiKey };
  if (config.baseUrl) {
    options.baseUrl = config.baseUrl;
  }
  return new GoogleGenAI(options);
};

/**
 * Retry Helper with Exponential Backoff
 * Handles 503 (Overloaded) and 500 (Internal Error) responses.
 */
const retryWithBackoff = async <T>(
  operation: () => Promise<T>,
  retries: number = 4, // Increased retries for stability
  baseDelay: number = 2000
): Promise<T> => {
  let lastError: any;
  for (let i = 0; i < retries; i++) {
    try {
      return await operation();
    } catch (error: any) {
      lastError = error;
      const errMsg = (error.message || JSON.stringify(error)).toLowerCase();
      
      const isRetryable = 
        errMsg.includes('503') || 
        errMsg.includes('overloaded') || 
        errMsg.includes('unavailable') ||
        errMsg.includes('500') || 
        errMsg.includes('internal server error') ||
        errMsg.includes('fetch failed');

      if (isRetryable && i < retries - 1) {
        const delay = baseDelay * Math.pow(2, i) + (Math.random() * 500); // Backoff + Jitter
        console.warn(`Gemini API Error (Attempt ${i + 1}/${retries}): ${errMsg}. Retrying in ${Math.round(delay)}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
};

// Helper to convert File to Base64
const fileToPart = async (file: File) => {
  return new Promise<{ inlineData: { data: string; mimeType: string } }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      if (!result) {
        reject(new Error("File reading failed"));
        return;
      }
      const base64String = result.split(',')[1];
      resolve({
        inlineData: {
          data: base64String,
          mimeType: file.type,
        },
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

// Helper for raw base64 string
const base64ToPart = (base64Url: string) => {
  const mimeMatch = base64Url.match(/^data:(image\/\w+);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
  const data = base64Url.replace(/^data:image\/\w+;base64,/, '');
  return {
    inlineData: {
      data,
      mimeType
    }
  };
};

/**
 * Helper: Crop a specific area from an image file based on normalized coordinates
 */
const cropImage = async (file: File, box: [number, number, number, number]): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const [ymin, xmin, ymax, xmax] = box;
      
      const realX = (xmin / 1000) * img.width;
      const realY = (ymin / 1000) * img.height;
      const realW = ((xmax - xmin) / 1000) * img.width;
      const realH = ((ymax - ymin) / 1000) * img.height;

      // Add a small padding to the crop (5%)
      const paddingX = realW * 0.05;
      const paddingY = realH * 0.05;

      const finalX = Math.max(0, realX - paddingX);
      const finalY = Math.max(0, realY - paddingY);
      const finalW = Math.min(img.width - finalX, realW + paddingX * 2);
      const finalH = Math.min(img.height - finalY, realH + paddingY * 2);

      canvas.width = finalW;
      canvas.height = finalH;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, finalX, finalY, finalW, finalH, 0, 0, finalW, finalH);
        resolve(canvas.toDataURL('image/png'));
      } else {
        resolve("");
      }
    };
    img.src = URL.createObjectURL(file);
  });
};

/**
 * Step 1A: Analyze the uploaded PRODUCT images
 */
export const analyzeNails = async (productFiles: File[], config: ApiConfig, analysisModel: string): Promise<NailAnalysis> => {
  const ai = getGenAIClient(config);
  const imageParts = await Promise.all(productFiles.map(fileToPart));

  const prompt = `
    你是一位专业的美甲鉴定师。请仔细分析上传的穿戴甲图片。
    
    【核心任务】：识别甲片及其在图片中的准确位置，并按照标准工业顺序编号。
    
    1. **检测 (Detection)**：
       - 请检测图片中所有的指甲片。
       - 返回每个甲片的 **2D 边界框 (box_2d)**，格式为 [ymin, xmin, ymax, xmax]，范围 0-1000。

    2. **严格排序规则 (Strict Sorting)**：
       - 必须严格按照 **从左到右，从上到下** 的视觉顺序对甲片进行排序。
       - **标准布局假设**：
         - 如果检测到 10 个甲片：
            - **第 1-5 个** (上排) = **左手** (拇指 -> 食指 -> 中指 -> 无名指 -> 小指)。
            - **第 6-10 个** (下排) = **右手** (小指 -> 无名指 -> 中指 -> 食指 -> 拇指)。
         - 如果检测到 5 个甲片：
            - 默认为 **右手** (拇指 -> 小指)。

    3. **详细描述 (Description)**：
       - 针对每个检测到的甲片，描述其颜色、图案、装饰物。
       - 在 id 中包含其序号 (例如 nail-1, nail-2...)。

    请以JSON格式返回结果。
  `;

  const response = await retryWithBackoff<GenerateContentResponse>(() => ai.models.generateContent({
    model: analysisModel || 'gemini-3.0-pro',
    contents: {
      parts: [...imageParts, { text: prompt }],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedCount: { type: Type.INTEGER, description: "检测到的甲片总数" },
          handType: { type: Type.STRING, enum: ['left', 'right', 'both', 'unknown'], description: "整套甲片所属的手部类型" },
          styleSummary: { type: Type.STRING, description: "美甲风格的详细中文描述" },
          nails: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING, description: "Unique identifier, e.g., 'nail-1'" },
                box_2d: { 
                  type: Type.ARRAY, 
                  items: { type: Type.INTEGER }, 
                  description: "Bounding box [ymin, xmin, ymax, xmax] scaled 0-1000" 
                },
                hand: { type: Type.STRING, enum: ['left', 'right', 'unknown'], description: "该甲片属于哪只手" },
                finger: { type: Type.STRING, enum: ['thumb', 'index', 'middle', 'ring', 'pinky'], description: "该甲片属于哪个手指" },
                description: { type: Type.STRING, description: "该甲片的详细视觉特征描述" }
              },
              required: ['id', 'box_2d', 'hand', 'finger', 'description']
            }
          }
        },
        required: ['detectedCount', 'handType', 'styleSummary', 'nails']
      }
    }
  }));

  if (!response.text) {
    throw new Error("分析失败: 模型未返回数据");
  }

  const analysis = JSON.parse(response.text) as NailAnalysis;

  if (productFiles.length > 0) {
    for (const nail of analysis.nails) {
      nail.croppedImage = await cropImage(productFiles[0], nail.box_2d);
    }
  }

  return analysis;
};

/**
 * Step 1B: Analyze the uploaded MODEL image (Detect Fingers)
 */
export const analyzeHandModel = async (modelFile: File, config: ApiConfig, analysisModel: string): Promise<NailAnalysis> => {
  const ai = getGenAIClient(config);
  const imagePart = await fileToPart(modelFile);

  // 强化提示词：专注于解剖结构识别 + 锚点逻辑
  const prompt = `
    作为一位人体解剖学和手部模特专家，请分析这张参考图片。
    
    【核心任务】：检测并识别图片中所有可见的手指。
    
    【锚点识别策略 (Anchor Strategy)】：
    1. **锚点 1 (拇指)**：寻找形状最宽、关节最少、位置最独立的手指。这是 **Thumb (拇指)**。
    2. **锚点 2 (小指)**：寻找位于手掌最边缘、长度最短、最纤细的手指。这是 **Pinky (小指)**。
    3. **推导无名指 (Ring Deduction)**：紧邻小指的那根手指，**必须**是 **Ring (无名指)**。
    4. **推导食指 (Index Deduction)**：紧邻拇指的那根手指，**必须**是 **Index (食指)**。
    5. **推导中指 (Middle Deduction)**：位于食指和无名指中间，通常最长的那根，是 **Middle (中指)**。
    
    【执行步骤】：
    1. **检测 (Detection)**：
       - 返回每一个可见手指指尖/甲床位置的 **2D 边界框**。
    
    2. **识别 (Identification)**：
       - 严格区分 **左手 (Left)** 和 **右手 (Right)**。
       - 使用上述【锚点策略】来确定具体手指名称。
    
    3. **姿态描述**：
       - 简要描述手部的姿势。
  `;

  const response = await retryWithBackoff<GenerateContentResponse>(() => ai.models.generateContent({
    model: analysisModel || 'gemini-3.0-pro',
    contents: {
      parts: [imagePart, { text: prompt }],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedCount: { type: Type.INTEGER },
          handType: { type: Type.STRING, enum: ['left', 'right', 'both', 'unknown'] },
          styleSummary: { type: Type.STRING, description: "Description of the hand pose and lighting" },
          nails: { // Reusing 'nails' array structure for 'fingers'
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING, description: "e.g. 'finger-1'" },
                box_2d: { 
                  type: Type.ARRAY, 
                  items: { type: Type.INTEGER }, 
                  description: "Bounding box of the finger tip/nail bed [ymin, xmin, ymax, xmax]" 
                },
                hand: { type: Type.STRING, enum: ['left', 'right', 'unknown'] },
                finger: { type: Type.STRING, enum: ['thumb', 'index', 'middle', 'ring', 'pinky'] },
                description: { type: Type.STRING, description: "Pose description" }
              },
              required: ['id', 'box_2d', 'hand', 'finger']
            }
          }
        },
        required: ['detectedCount', 'handType', 'styleSummary', 'nails']
      }
    }
  }));

  if (!response.text) return { detectedCount: 0, handType: 'unknown', styleSummary: '', nails: [] };
  return JSON.parse(response.text) as NailAnalysis;
};

/**
 * Utility: Detect nails in an existing (generated) image base64 string
 */
export const detectNailsInBase64 = async (imageBase64: string, config: ApiConfig, analysisModel: string): Promise<NailItem[]> => {
  const ai = getGenAIClient(config);
  const imagePart = base64ToPart(imageBase64);

  const prompt = `
    Analyze the image and detect all visible fingernails/nail art.
    
    **STRATEGY FOR FINGER ID**:
    1. Locate the **Pinky** (smallest, outer edge).
    2. The finger NEXT to the Pinky is ALWAYS the **Ring Finger**.
    3. Locate the **Thumb** (distinctive, opposing).
    4. The finger NEXT to the Thumb is ALWAYS the **Index Finger**.
    5. The remaining middle finger is the **Middle Finger**.

    Return a list of detected nails with their bounding boxes and identifying information.
  `;

  const response = await retryWithBackoff<GenerateContentResponse>(() => ai.models.generateContent({
    model: analysisModel || 'gemini-3.0-pro',
    contents: {
      parts: [imagePart, { text: prompt }],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
           nails: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING, description: "Unique identifier, e.g. 'detected-1'" },
                box_2d: { 
                  type: Type.ARRAY, 
                  items: { type: Type.INTEGER }, 
                  description: "Bounding box [ymin, xmin, ymax, xmax] scaled 0-1000" 
                },
                hand: { type: Type.STRING, enum: ['left', 'right', 'unknown'] },
                finger: { type: Type.STRING, enum: ['thumb', 'index', 'middle', 'ring', 'pinky', 'unknown'] },
                description: { type: Type.STRING }
              }
            }
          }
        }
      }
    }
  }));

  if (!response.text) return [];
  const result = JSON.parse(response.text);
  return result.nails || [];
};

/**
 * AI Quality Control Agent
 */
const verifyImageConsistency = async (
  originalParts: any[], 
  generatedImageBase64: string,
  config: ApiConfig,
  analysisModel: string
): Promise<VerificationResult> => {
  const ai = getGenAIClient(config);
  const cleanBase64 = generatedImageBase64.replace(/^data:image\/(png|jpeg|jpg);base64,/, '');

  const prompt = `
    你是一位美甲产品质量控制（QC）专家。
    输入：1.原始产品图 2.生成的效果图。
    
    【核心验证任务】：
    1. **解剖学检查 (重要)**：
       - 检查手部结构是否正常。
       - **必须确认**：每只手严格只有5根手指。禁止出现6指、残缺或融合的手指。
       - 画面中最多只能有2只手。
    
    2. **产品还原度**：
       - 检查甲片图案是否与原图一致，位置是否正确映射。
       
    3. **手指逻辑检查 (Logic Check)**：
       - 无名指是否紧邻小指？
       - 食指是否紧邻拇指？
    
    如果发现手指数量错误（如6指），请直接给出低分（<50）并在 reason 中明确指出。
    
    返回JSON：score (0-100), reason (中文理由)。
  `;

  const response = await retryWithBackoff<GenerateContentResponse>(() => ai.models.generateContent({
    model: analysisModel || 'gemini-3.0-pro',
    contents: {
      parts: [
        ...originalParts,
        { inlineData: { mimeType: 'image/png', data: cleanBase64 } },
        { text: prompt }
      ]
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          score: { type: Type.INTEGER },
          reason: { type: Type.STRING }
        },
        required: ['score', 'reason']
      }
    }
  }));

  if (!response.text) return { score: 0, reason: "验证失败" };
  return JSON.parse(response.text) as VerificationResult;
};


/**
 * Step 2: Generate with Banana Pro
 */
export const generatePromotionalImage = async (
  productFiles: File[],
  modelFile: File | null,
  analysis: NailAnalysis, // Source Product Analysis
  userPrompt: string,
  resolution: Resolution,
  editBaseImage: File | null = null,
  replacementRequests: ReplacementRequest[] = [],
  modelAnalysis: NailAnalysis | null = null, // Target Model Finger Analysis
  config: ApiConfig,
  generationModel: string,
  aspectRatio: string,
  analysisModel: string // For QC verification
): Promise<{ url: string; verification: VerificationResult }> => {
  const ai = getGenAIClient(config);
  // Prepare parts for the request
  const productParts = await Promise.all(productFiles.map(fileToPart));
  
  let referenceParts: any[] = [];
  if (modelFile) {
    referenceParts.push(await fileToPart(modelFile));
  }
  
  // Handle Replacement Images
  let replacementPromptSection = "";
  const replacementImageParts: any[] = [];
  
  if (replacementRequests.length > 0) {
     replacementPromptSection = "\n**REPLACEMENT PATCH MAPPING (CRITICAL)**:\n";
     replacementRequests.forEach((req, idx) => {
         replacementImageParts.push(base64ToPart(req.sourceImage));
         // Map the index of the replacement part
         replacementPromptSection += `
         - **LOCATION**: The finger defined as **${req.finger}**.
         - **VISUAL MARKER**: Look for the **GREEN BOX** indicating this finger on the Main Canvas.
         - **SOURCE TEXTURE**: Use **Replacement Patch #${idx + 1}** (the small crop image provided).
         - **ACTION**: Texture Transfer. Apply the design from the Patch onto the nail bed inside the Green Box.
         `;
     });
  }

  // --- STRICT LOGIC MAPPING FOR 10-NAIL PACKS ---
  const nailMappingLogic = `
    **ABSOLUTE INDEX-TO-FINGER MAPPING RULES**:
    You are analyzing a standard 10-nail pack product image. The source nails are indexed 1-10 based on reading order (Left->Right, Top->Bottom).
    
    You MUST apply the source nail to the generated finger according to this table. 
    If a finger is hidden/not generated, DO NOT use that source nail.
    
    [LEFT HAND MAPPING]
    - Generated **Left Thumb**  -> MUST use Source Nail Index #1
    - Generated **Left Index**  -> MUST use Source Nail Index #2
    - Generated **Left Middle** -> MUST use Source Nail Index #3
    - Generated **Left Ring**   -> MUST use Source Nail Index #4
    - Generated **Left Pinky**  -> MUST use Source Nail Index #5
    
    [RIGHT HAND MAPPING]
    - Generated **Right Thumb**  -> MUST use Source Nail Index #10
    - Generated **Right Index**  -> MUST use Source Nail Index #9
    - Generated **Right Middle** -> MUST use Source Nail Index #8
    - Generated **Right Ring**   -> MUST use Source Nail Index #7
    - Generated **Right Pinky**  -> MUST use Source Nail Index #6

    **SCENARIO EXAMPLES**:
    - If the pose only shows the Left Hand (4 fingers, no thumb), you must use Source Nails #2, #3, #4, #5. Source #1 is ignored.
    - If the pose shows Right Hand Middle Finger, you MUST use Source Nail #8.
    - NEVER apply a Left Hand nail (Index 1-5) to a Right Hand finger.
  `;

  // --- Source Mapping Construction (Visual Description fallback) ---
  const nailMappingDescriptions = analysis.nails.map((n, index) => {
    return `[Source Index #${index + 1}]: ${n.description}`;
  }).join('\n');

  // --- Target Layout Construction ---
  let targetLayoutInstruction = "";
  if (modelAnalysis && modelAnalysis.nails.length > 0) {
      targetLayoutInstruction = "\n\n**STRICT TARGET COORDINATE MAPPING (Target Hand Model)**:\n";
      targetLayoutInstruction += "You MUST place the source nails onto the exact coordinates of the fingers in the model image below:\n";
      modelAnalysis.nails.forEach(finger => {
          const handStr = finger.hand === 'left' ? 'Left Hand' : 'Right Hand';
          const fingerStr = finger.finger.toUpperCase();
          const [ymin, xmin, ymax, xmax] = finger.box_2d;
          targetLayoutInstruction += `- **Target ${handStr} ${fingerStr}**: Box [${ymin}, ${xmin}, ${ymax}, ${xmax}]. \n`;
      });
  }

  // --- STRICT ANATOMICAL & TOPOLOGICAL RULES ---
  const anatomicalRules = `
    **CRITICAL ANATOMICAL & POSE CONSTRAINTS**:
    1. **HAND COUNT**: Maximum 2 hands. 
    2. **FINGER COUNT**: Each hand must have EXACTLY 5 fingers. NO EXCEPTIONS.
    
    **SPATIAL LOGIC & FINGER DEDUCTION (ANCHOR STRATEGY)**:
    - **Thumb Anchor**: The thumb is usually the lowest or most separate digit.
    - **Pinky Anchor**: The pinky is the smallest digit on the outer edge.
    - **Ring Finger Rule**: The finger immediately adjacent to the Pinky is ALWAYS the Ring Finger. Never confuse Ring with Index.
    - **Index Finger Rule**: The finger immediately adjacent to the Thumb is ALWAYS the Index Finger.
    - **Middle Finger Rule**: The finger in the center (between Index and Ring) is the Middle Finger.
    
    Use these anchors to ensure you apply the correct texture (e.g. Ring Finger texture) to the correct finger in the image.
  `;

  let basePrompt = "";
  let contentParts: any[] = [];
  
  if (editBaseImage) {
    // --- EDITING MODE: STRICT MASKED INPAINTING ---
    const editBasePart = await fileToPart(editBaseImage);
    
    // Construct strict editing prompt
    basePrompt = `
      **ROLE**: Strict Image Processor (Inpainting Engine).
      
      **STRICT NEGATIVE CONSTRAINTS**:
      - Do NOT include any watermarks, text, signatures, logos, or UI elements.
      - Maintain photorealism.
      
      **INPUT**: 
      1. **Base Image** (Contains GREEN BOX markings).
      2. **Patches** (Source textures).
      
      **TASK**: 
      Perform a localized edit ONLY within the marked areas.
      
      **STRICT RULES FOR PIXEL PRESERVATION**:
      1. **BACKGROUND & UNMARKED FINGERS**: You MUST COPY these pixels EXACTLY from the Base Image. DO NOT REGENERATE THEM. DO NOT IMPROVE THEM. They must remain bit-for-bit identical to the input (ignoring the green lines).
      2. **MARKED AREAS (Green Boxes)**: Inside these boxes, replace the nail content with the provided Patch. Remove the green box lines.
      3. **GLOBAL CHANGES**: FORBIDDEN. Do not change lighting. Do not change skin tone. Do not change the pose.
      
      ${replacementPromptSection}
      
      **USER INSTRUCTION**: ${userPrompt || "Fix the marked nails."}
      
      ${anatomicalRules}
      
      **OUTPUT**: The exact original image, but with the specific marked nails updated.
    `;
    
    // Order matters: Main Canvas first
    contentParts = [
      editBasePart,           
      ...replacementImageParts, 
      { text: basePrompt }
    ];
    
  } else {
    // --- CREATION MODE ---
    basePrompt = `
      Create a high-end, commercial nail art promotional image.
      
      **STRICT NEGATIVE CONSTRAINTS**:
      - Do NOT include any watermarks, text, signatures, logos, or UI elements in the image.
      - The image must be completely clean and photorealistic.
      
      ${nailMappingLogic}

      **SOURCE DESCRIPTIONS**:
      ${nailMappingDescriptions}

      ${targetLayoutInstruction}
      
      **Rendering Rules**:
      1. **STRICT PLACEMENT**: If coordinates are provided, use them.
      2. **Consistency**: The texture, color, and glossy finish must match the source.
      
      ${anatomicalRules}
      
      **Reference Model**:
      ${modelFile ? "Use the provided reference image for the hand pose." : "Generate an elegant hand model."}
      
      ${userPrompt ? `\n**User Request**: ${userPrompt}` : ""}
    `;
    
    contentParts = [
      ...productParts,
      ...referenceParts,
      { text: basePrompt }
    ];
  }

  // Generation Loop
  let attempt = 1;
  const maxAttempts = 2; 
  let currentPrompt = basePrompt;
  let bestResult: { url: string; verification: VerificationResult } | null = null;

  while (attempt <= maxAttempts) {
    console.log(`Generation Attempt ${attempt}/${maxAttempts} (Mode: ${editBaseImage ? 'Edit' : 'Create'})`);
    
    if (contentParts.length > 0) {
        contentParts[contentParts.length - 1] = { text: currentPrompt };
    }

    const response = await retryWithBackoff<GenerateContentResponse>(() => ai.models.generateContent({
      model: generationModel || 'gemini-3.0-pro',
      contents: { parts: contentParts },
      config: {
        imageConfig: {
          imageSize: resolution,
          aspectRatio: aspectRatio || "3:4" 
        }
      }
    }));

    let generatedImageUrl = "";
    let refusalText = "";

    const candidate = response.candidates?.[0];
    if (candidate?.content?.parts) {
      for (const part of candidate.content.parts) {
        if (part.inlineData) {
          generatedImageUrl = `data:image/png;base64,${part.inlineData.data}`;
          break;
        } else if (part.text) {
          refusalText += part.text;
        }
      }
    }

    if (!generatedImageUrl) {
       const finishReason = candidate?.finishReason;
       let errorMsg = refusalText || finishReason || "No image data returned";
       if (attempt === maxAttempts) throw new Error("Image generation failed: " + errorMsg);
       console.warn(`Attempt ${attempt} failed: ${errorMsg}`);
    } else {
      // Verification
      const verification = await verifyImageConsistency(productParts, generatedImageUrl, config, analysisModel);
      console.log(`Verification Score: ${verification.score}`);

      const currentResult = { url: generatedImageUrl, verification };
      if (!bestResult || verification.score > bestResult.verification.score) {
        bestResult = currentResult;
      }

      if (verification.score >= 80) break;

      if (attempt < maxAttempts) {
        currentPrompt = basePrompt + `\n\n【QC FEEDBACK】: Previous attempt failed checks (${verification.reason}). Please FIX strictly.`;
      }
    }
    attempt++;
  }

  if (bestResult) return bestResult;
  throw new Error("Generation failed consistency checks.");
};
