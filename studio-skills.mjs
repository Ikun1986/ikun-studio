const builtins = [
  {
    dir: 'ikun-storyboard',
    name: '剧本转分镜',
    enName: 'Script to storyboard',
    description: '将故事、脚本或广告文案拆成有时码、画面与声音的分镜表。',
    enDescription: 'Turn a story or script into a shot list with timing, visuals and sound.',
    category: 'planning',
    instructions: [
      '先锁定成片时长、画幅、叙事目标和必须表现的信息。把素材、品牌和拍摄限制单列出来，缺失信息注明假设。',
      '按叙事节拍切分镜头。为每镜填写起止时间、景别、视角、主体动作、场景、对白或环境声、转场及连续性要求。',
      '把群体动作和多次机位变化拆成独立镜头。前后镜头核对视线、运动方向、道具位置和昼夜。合计时长须与目标一致。'
    ],
    output: '分镜表和待确认的画面约束。每镜附一条适合静帧的描述及一条适合动态画面的描述。'
  },
  {
    dir: 'ikun-look-development',
    name: '角色与场景视觉设定',
    enName: 'Character and scene look development',
    description: '把人物、服装、道具和场景设定整理成可在多镜头反复引用的视觉说明。',
    enDescription: 'Create a reusable continuity guide for characters, wardrobe, props and sets.',
    category: 'planning',
    instructions: [
      '将固定设定与可变化设定分开。固定设定写入角色轮廓、发型、着装标识、标志性道具与场景地标。',
      '为每个角色和场景分配稳定的简短代号，用这些代号列出应保持一致的细节以及参考图的用途。',
      '准备全身、近景、侧面和关键环境的参考图清单。按镜头记录允许变化的动作、机位、时间与光线。'
    ],
    output: '视觉设定表、参考图清单及逐镜连续性检查项。'
  },
  {
    dir: 'ikun-image-prompt',
    name: 'AI 生图提示词',
    enName: 'Image generation prompts',
    description: '把创意需求写成适合主图、分镜静帧或视频起始帧的生图提示词。',
    enDescription: 'Write prompts for key art, storyboard frames and video starting frames.',
    category: 'image',
    instructions: [
      '依次描述主体与动作、构图与景别、环境、光线、色彩和材质。用可见细节表达风格意图。',
      '指定画幅、预留文案区域及可裁切边缘。需要准确排版时，分离画面生成和后期排版。',
      '参考图注明各自控制构图、人物还是色调。只有目标模型明确支持时才给出负面提示词和附加参数。',
      '提供一条主方案及最多两条单变量对比方案，写明每次变化的因素，便于筛图。'
    ],
    output: '可直接使用的提示词、选填参数和成片验收条件。'
  },
  {
    dir: 'ikun-image-revision',
    name: '图像局部修订与延展',
    enName: 'Image inpainting and outpainting',
    description: '为局部重绘、移除元素、替换背景和扩图制定细化指令。',
    enDescription: 'Plan inpainting, object removal, background replacement and canvas extension.',
    category: 'image',
    instructions: [
      '明确结果尺寸、改动区和保留区。用画面位置或主体部件指定边界，给出遮罩应包含的边缘。',
      '局部重绘时分别描述新内容、接触阴影、反射和遮挡。扩图时延续现有透视、景深、光向和纹理。',
      '逐次只指定一类修改。可能影响人物或背景连续性的改动分为备选步骤。',
      '验收时比较边缘接缝、未选区偏移、人物特征、清晰度和后续画幅可裁切性。'
    ],
    output: '带顺序的修改说明，每步包含遮罩范围、生成指令和验收项。'
  },
  {
    dir: 'ikun-video-prompt',
    name: 'AI 视频运镜和动作提示词',
    enName: 'Video motion prompts',
    description: '为文生视频、图生视频和首尾帧生成组织连续动作、运镜及结束姿势。',
    enDescription: 'Describe motion, camera movement and ending poses for generated shots.',
    category: 'video',
    instructions: [
      '按起始状态、主体动作、镜头运动、结束状态书写。将景别、动作方向和物体接触点写清楚。',
      '优先保留一项核心动作和一条运镜轨迹。把复杂动作拆成短镜头，并为剪辑留出动作承接帧。',
      '图生视频重点描述画面发生的变化，并保留关键的服装、道具和空间关系。只有服务支持时才指定自定义首尾帧或时间标记。',
      '给出动作幅度和速度的对比方案，提前列出需要检查的抖动、重影和变形。'
    ],
    output: '按镜头排列的提示词、输入素材要求、时长与验收条件。'
  },
  {
    dir: 'ikun-editing-plan',
    name: '短片剪辑与节奏',
    enName: 'Short-form editing plan',
    description: '根据镜头素材和叙事目标产出带时间线、转场和声音衔接的剪辑方案。',
    enDescription: 'Create an edit plan with timecodes, cuts, transitions and sound bridges.',
    category: 'editing',
    instructions: [
      '先区分原素材时码和成片时码。统一使用项目帧率，按镜头编号引用可确认的素材。',
      '用镜头选择和景别变化控制节奏，明确开头、转折和收束。对视线和轴线变化记录所需的过渡镜头。',
      '为转场写清动机，对对白和环境声必要的位置考虑声音先入或延出。',
      '核对镜头排序、总时长、素材可用区间、对白停顿和音乐落点。缺少的镜头另列补拍或补生成清单。'
    ],
    output: '剪辑时间线表，含时间区间、素材编号、画面、声音、过渡和待补素材。'
  },
  {
    dir: 'ikun-voiceover-cues',
    name: '配音与声音设计',
    enName: 'Voice-over and sound cues',
    description: '为视频编写口播、停顿、情绪指示、环境声和音乐提示。',
    enDescription: 'Plan narration, pauses, delivery, ambience and music cues.',
    category: 'audio',
    instructions: [
      '按分镜和总时长切分台词。标记专名的读音、重点词、停顿和情绪变化，给停顿和转场预留时间。',
      '分别标记对白、音乐、环境声和拟音。记录声音开始和结束的时机，以及哪些段落需要给对白让位。',
      '提出必要的字幕分段提示和预听检查。听读后再根据实际语速调整台词长度。',
      '需要模仿真实人物声音时先确认有相应授权，配乐的授权状态列入交付说明。'
    ],
    output: '按时码的台词与声音提示表、发音表和预听检查项。'
  },
  {
    dir: 'ikun-captions-delivery',
    name: '字幕和多画幅交付',
    enName: 'Captions and aspect ratios',
    description: '对字幕分行、时码和 16:9、9:16、1:1 画面交付进行规划。',
    enDescription: 'Plan caption layout and create a delivery matrix for multiple aspect ratios.',
    category: 'editing',
    instructions: [
      '从真实对白或用户确认的台词整理字幕，按自然语义断行。明示无法听清或待确认的文字。',
      '成片时码要单调递增，检查开始与结束位置、相邻字幕间隔及画面切点。按目标平台确认读速和行数要求。',
      '逐个画幅检查人物、商品、重要文字与字幕，记录需要重新构图或重渲染的镜头。',
      '区分视频烧录字幕和独立字幕文件，按平台已核对的规范填写输出分辨率、帧率和格式。'
    ],
    output: '字幕时间线、改版镜头清单和交付规格表。'
  },
  {
    dir: 'ikun-media-review',
    name: '生成素材质检',
    enName: 'Generated media quality review',
    description: '对生成图片和视频按镜头定位构图、时序、连续性和交付缺陷。',
    enDescription: 'Locate framing, temporal, continuity and delivery issues in generated media.',
    category: 'quality',
    instructions: [
      '先记录收到的文件、样帧和分镜要求。按已实际检查、仅有描述、待验证标明证据。',
      '图片检查边缘、重复纹理、肢体、文字、商标和透明通道。视频补查起中末帧、主体一致性、光影跳变、运动边缘和音画同步。',
      '缺陷记录镜头编号、位置、时码、严重度和建议修复。优先区分可后期修复与需要重新生成的镜头。',
      '复查修订版时，同时检查指定修复点和受影响的连续性。'
    ],
    output: '按优先级排序的质检表、可交付素材与待复查素材清单。'
  },
  {
    dir: 'ikun-production-budget',
    name: '生成批次与预算计划',
    enName: 'Generation batch and budget plan',
    description: '按镜头难度、参考素材和用户预算计划试样、返工与最终生成批次。',
    enDescription: 'Plan pilot generations, rework and final renders within a production budget.',
    category: 'planning',
    instructions: [
      '整理镜头依赖关系、出片时长、分辨率、参考素材以及候选模型。价格和配额以用户给定数据或官方信息为依据，注明币种与日期。',
      '选择能验证构图、风格和运动难点的少量镜头做试样，先定义通过条件与最大尝试次数。',
      '按单位价格、尝试次数及预留返工量给出基础与上限估算，将未知价格单列。',
      '正式生成前汇总已通过镜头、待补参考和可能产生费用的动作，保留可替换的低成本方案。'
    ],
    output: '批次表、费用估算、验证指标和需要用户决定的费用项。'
  }
];

const skills = new Map(builtins.map(({ instructions, output, ...metadata }) => {
  const { dir, name, description } = metadata;
  const content = [
    '---',
    'name: ' + dir,
    'description: ' + JSON.stringify(description),
    '---',
    '',
    '# ' + name,
    '',
    '## 使用流程',
    '',
    ...instructions.map((item, index) => (index + 1) + '. ' + item),
    '',
    '## 交付格式',
    '',
    output
  ].join('\n') + '\n';
  const path = 'builtin:' + dir + '/SKILL.md';
  return [dir, {
    info: { ...metadata, source: 'builtin', path, bytes: Buffer.byteLength(content), lines: content.trimEnd().split('\n').length },
    article: { path, content }
  }];
}));

export function listBundledSkills() {
  return Array.from(skills.values(), ({ info }) => ({ ...info }));
}

export function readBundledSkill(dir) {
  const entry = skills.get(dir);
  return entry ? { ...entry.article } : null;
}
