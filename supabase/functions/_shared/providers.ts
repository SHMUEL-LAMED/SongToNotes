/** The language-model services the ai function can talk to, and the admin area checks. */

export type Provider = {
  id: string;
  label: string;
  base: string;
  /** The setting names that hold this provider's key, in order. */
  keys: string[];
  /** Tried in order; the first that answers is remembered. */
  models: string[];
  /** Some services still reject `max_completion_tokens`. */
  tokenParam?: "max_tokens" | "max_completion_tokens";
  /** Free of charge at the time of writing, within a daily or per-minute allowance. */
  free: boolean;
  /** Extra headers the service asks for. */
  headers?: Record<string, string>;
};

/**
 * The services this function can talk to. All of them speak the OpenAI chat
 * API, so the only differences are the address, the key and the model names.
 * The order here is the default order they are tried in: the fastest free
 * ones first, the paid ones last.
 */
export const PROVIDERS: Provider[] = [
  {
    id: "groq",
    label: "Groq",
    base: "https://api.groq.com/openai/v1",
    keys: ["GROQ_API_KEY", "AI_GROQ_KEY", "STT_API_KEY"],
    // llama-3.3-70b-versatile and llama-3.1-8b-instant were retired by Groq
    // (they answer 404 now); each model has its own per-minute allowance, so
    // a third family keeps an answer coming when the other two are spent.
    models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
    free: true,
  },
  {
    id: "cerebras",
    label: "Cerebras",
    base: "https://api.cerebras.ai/v1",
    keys: ["CEREBRAS_API_KEY", "AI_CEREBRAS_KEY"],
    models: ["gpt-oss-120b", "llama-3.3-70b", "qwen-3-235b-a22b-instruct-2507", "llama3.1-8b"],
    free: true,
  },
  {
    id: "gemini",
    label: "Google Gemini",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    keys: ["GEMINI_API_KEY", "GOOGLE_API_KEY", "AI_GEMINI_KEY"],
    // Google retires numbered models for keys that did not use them before,
    // while still listing them (gemini-2.x answered 404 to this project). The
    // "latest" aliases follow Google to whatever model is current.
    models: ["gemini-flash-latest", "gemini-3.5-flash", "gemini-flash-lite-latest", "gemini-3.5-flash-lite"],
    tokenParam: "max_tokens",
    free: true,
  },
  {
    id: "github",
    label: "GitHub Models",
    base: "https://models.github.ai/inference",
    keys: ["GITHUB_MODELS_TOKEN", "GITHUB_TOKEN", "AI_GITHUB_KEY"],
    models: ["openai/gpt-4.1-mini", "openai/gpt-4o-mini", "meta/Llama-3.3-70B-Instruct", "mistral-ai/Mistral-Nemo"],
    tokenParam: "max_tokens",
    free: true,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    base: "https://openrouter.ai/api/v1",
    keys: ["OPENROUTER_API_KEY", "AI_OPENROUTER_KEY"],
    // The ":free" suffix is OpenRouter's own marker for a model that costs nothing.
    models: [
      "google/gemini-2.0-flash-exp:free",
      "meta-llama/llama-3.3-70b-instruct:free",
      "qwen/qwen-2.5-72b-instruct:free",
      "mistralai/mistral-small-3.2-24b-instruct:free",
    ],
    free: true,
    headers: { "HTTP-Referer": "https://shmuel-lamed.github.io/SongToNotes/", "X-Title": "SongToNotes" },
  },
  {
    id: "mistral",
    label: "Mistral",
    base: "https://api.mistral.ai/v1",
    keys: ["MISTRAL_API_KEY", "AI_MISTRAL_KEY"],
    models: ["mistral-small-latest", "open-mistral-nemo", "mistral-large-latest"],
    tokenParam: "max_tokens",
    free: true,
  },
  {
    id: "sambanova",
    label: "SambaNova",
    base: "https://api.sambanova.ai/v1",
    keys: ["SAMBANOVA_API_KEY", "AI_SAMBANOVA_KEY"],
    models: ["Meta-Llama-3.3-70B-Instruct", "Llama-4-Maverick-17B-128E-Instruct", "Meta-Llama-3.1-8B-Instruct"],
    tokenParam: "max_tokens",
    free: true,
  },
  {
    id: "nvidia",
    label: "NVIDIA NIM",
    base: "https://integrate.api.nvidia.com/v1",
    keys: ["NVIDIA_API_KEY", "AI_NVIDIA_KEY"],
    models: ["meta/llama-3.3-70b-instruct", "openai/gpt-oss-120b", "qwen/qwen3-235b-a22b"],
    tokenParam: "max_tokens",
    free: true,
  },
  {
    id: "huggingface",
    label: "Hugging Face",
    base: "https://router.huggingface.co/v1",
    keys: ["HF_TOKEN", "HUGGINGFACE_API_KEY", "AI_HF_KEY"],
    models: ["meta-llama/Llama-3.3-70B-Instruct", "Qwen/Qwen2.5-72B-Instruct", "mistralai/Mistral-Nemo-Instruct-2407"],
    tokenParam: "max_tokens",
    free: true,
  },
  {
    id: "together",
    label: "Together",
    base: "https://api.together.xyz/v1",
    keys: ["TOGETHER_API_KEY", "AI_TOGETHER_KEY"],
    models: ["meta-llama/Llama-3.3-70B-Instruct-Turbo-Free", "meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo"],
    tokenParam: "max_tokens",
    free: true,
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    base: "https://api.deepseek.com/v1",
    keys: ["DEEPSEEK_API_KEY", "AI_DEEPSEEK_KEY"],
    models: ["deepseek-chat"],
    tokenParam: "max_tokens",
    free: false,
  },
  {
    id: "openai",
    label: "OpenAI",
    base: "https://api.openai.com/v1",
    keys: ["OPENAI_API_KEY", "AI_OPENAI_KEY"],
    models: ["gpt-4.1-mini", "gpt-4o-mini"],
    free: false,
  },
];
