export const dimensions = [
  "explanation",
  "problem_solving",
  "application",
] as const;
export type Dimension = (typeof dimensions)[number];
export const dimensionLabels: Record<Dimension, string> = {
  explanation: "Explain it",
  problem_solving: "Work it out",
  application: "Apply it",
};

export type Topic = {
  id: string;
  title: string;
  subtitle: string;
  question: string;
  dimensions: Dimension[];
  criteria: string;
  notes: string[];
  takeaway: string;
  example: string;
  followups: Record<
    Dimension,
    { question: string; criteria: string; example: string }
  >;
};

export const topics: Topic[] = [
  {
    id: "tokens",
    title: "Tokens & tokenization",
    subtitle: "How text becomes model input",
    question:
      "A friend says, ‘An LLM reads one word at a time, so a 100-word paragraph always uses 100 tokens.’ How would you explain what actually happens? Why might two equally long paragraphs use different numbers of tokens?",
    dimensions: ["explanation", "application"],
    criteria:
      "Distinguish words, tokens, and token IDs. Explain why equal word counts can yield different token counts, using a relevant example or factor.",
    notes: [
      "A tokenizer converts text into a sequence of token IDs. A token can represent a word, part of a word, punctuation, or a byte sequence.",
      "The tokenizer’s vocabulary and splitting rules determine the boundaries. Different models and languages can tokenize the same text differently.",
      "Context limits are measured in tokens. Word count alone cannot tell you whether an input will fit.",
    ],
    takeaway: "Tokens are pieces of text, not a word counter.",
    example:
      "A tokenizer splits text into pieces and maps them to IDs. Pieces can be whole words, word parts, or punctuation. Unusual words or a different language can need more pieces, so equal word counts don't guarantee equal token counts.",
    followups: {
      explanation: {
        question:
          "Explain the difference between a word, a token, and a token ID to someone who has never used an LLM.",
        criteria:
          "Distinguish a human word, a tokenizer-defined piece, and the number used to represent that piece.",
        example:
          "A word is a language unit separated by conventions like spaces. A token is a piece chosen by a tokenizer, possibly a part of a word. Its token ID is the number used to look that piece up in the model's vocabulary.",
      },
      problem_solving: {
        question:
          "A made-up tokenizer splits ‘unhappy’ into [‘un’, ‘happy’] and represents ‘!’ as [‘!’]. How many tokens are in ‘unhappy!’? Would another tokenizer necessarily agree?",
        criteria:
          "Use the supplied splitting rules to count tokens and explain whether the count generalizes to another tokenizer.",
        example:
          "Three tokens: un, happy, and !. Another tokenizer could split it differently because it has a different vocabulary and rules.",
      },
      application: {
        question:
          "Your app accepts multilingual essays with a 2,000-word limit. Is that enough to guarantee they fit in the model’s token context window? Explain what you would measure instead.",
        criteria:
          "Explain whether a word limit guarantees a token limit and describe what you would measure for a multilingual app.",
        example:
          "No. Languages and spellings tokenize differently. I would count tokens with the model's tokenizer and reserve context space for instructions and generated output.",
      },
    },
  },
  {
    id: "embeddings",
    title: "Embeddings",
    subtitle: "Representing meaning with numbers",
    question:
      "In a toy embedding space, ‘cat’ = [1, 0], ‘kitten’ = [0.9, 0.1], and ‘airplane’ = [0, 1]. Using Euclidean distance, which is closer to ‘cat’? Explain your calculation, what the closeness suggests, and one thing it does not prove.",
    dimensions: ["explanation", "problem_solving"],
    criteria:
      "Compare the two Euclidean distances with explicit calculations or equivalent squared-distance reasoning. Interpret proximity and explain a limit of that interpretation.",
    notes: [
      "An embedding represents an item as a vector: a list of numbers learned to capture useful relationships.",
      "Similarity is measured with a chosen metric, often cosine similarity. This activity uses Euclidean distance in a tiny, invented space.",
      "Nearby vectors can indicate related usage or meaning. They do not establish that two facts are true or two concepts are identical. Model input embeddings and embeddings used for search serve related but distinct roles.",
    ],
    takeaway:
      "Closeness is evidence of a learned relationship, not proof of truth.",
    example:
      "Kitten is closer. Its distance is sqrt((1−0.9)^2 + (0−0.1)^2) = sqrt(0.02), about 0.14. Airplane is sqrt(2), about 1.41. Closeness suggests a learned relationship, but doesn't prove the concepts are identical or any claim about them is true.",
    followups: {
      explanation: {
        question:
          "What is an embedding, and why is ‘these two vectors are close’ different from ‘these two statements are true’?",
        criteria:
          "Describe what an embedding represents and distinguish similarity from factual verification.",
        example:
          "An embedding is a learned list of numbers representing an item. Nearby vectors can mean related text, but a false statement can still be similar to a true one, so closeness doesn't verify truth.",
      },
      problem_solving: {
        question:
          "In a toy space, a query is [0, 0], document A is [3, 4], and document B is [1, 1]. Calculate their Euclidean distances to the query. Which would a nearest-neighbor search choose?",
        criteria:
          "Use the supplied vectors and metric to show your comparison, explaining each step and its interpretation.",
        example:
          "A is sqrt(3² + 4²) = 5 away. B is sqrt(1² + 1²) = sqrt(2), about 1.41 away. A nearest-neighbor search picks B.",
      },
      application: {
        question:
          "A search system finds an article with an embedding very close to your question. Can you immediately use it as a trustworthy answer? Describe the next check.",
        criteria:
          "Apply embedding similarity to a new use case and explain why a similar result still needs verification.",
        example:
          "No. Similarity suggests relevance. I would read the article, check its source and whether its actual claims support the answer, and check its date if the topic changes over time.",
      },
    },
  },
  {
    id: "generation",
    title: "Generation & limitations",
    subtitle: "Fluent doesn’t always mean factual",
    question:
      "An LLM confidently invents a citation for your essay. A classmate suggests lowering the temperature to zero to make it factual. Would that solve the problem? Explain why, then design a more reliable workflow for using the model to find and cite sources.",
    dimensions: ["explanation", "application"],
    criteria:
      "Explain what changing temperature can and cannot establish about a citation. Propose a workflow for checking source support and handling missing evidence.",
    notes: [
      "A language model generates a response by predicting a next token from its context, appending it, then predicting again. Fluent output alone is not proof that a claim is correct.",
      "Temperature changes a sampling distribution. Lowering it can reduce variation, but cannot make an unsupported claim true.",
      "For factual work, provide or retrieve reliable source material, inspect the originals, verify citations, and explicitly allow ‘not enough evidence.’ Retrieval helps grounding but still requires checking.",
    ],
    takeaway: "Verify the evidence, even when the answer sounds confident.",
    example:
      "No. Lower temperature reduces variation, not factual errors. The model can still choose a likely but invented citation. I would retrieve reliable original sources, ask for answers grounded in them, open each citation and check it supports the claim, and allow the model to say there isn't enough evidence.",
    followups: {
      explanation: {
        question:
          "Why can a model generate a perfectly grammatical citation for a paper that doesn’t exist? Would making its token choices less random guarantee the paper exists?",
        criteria:
          "Explain how a plausible citation can be generated, and evaluate whether less random token choices establish its existence.",
        example:
          "It has learned the pattern of citations and can generate plausible names and titles without verifying them. Less randomness changes token selection, not whether the paper exists.",
      },
      problem_solving: {
        question:
          "Your model proposes three citations. The first URL is broken, the second opens an unrelated paper, and the third opens a paper supporting the claim. Which can you cite as evidence, and what should happen to the other two?",
        criteria:
          "Evaluate each citation based on its availability and support for the claim. Explain how you would handle unverified or unrelated sources.",
        example:
          "Only the third currently supports the claim. I'd investigate the broken link and leave it unverified until I find the original. The unrelated paper doesn't support this claim and should be excluded. I wouldn't invent replacements.",
      },
      application: {
        question:
          "You are building a campus FAQ assistant. How would you handle a question whose answer is missing from the university documents, even if the model can invent a plausible answer?",
        criteria:
          "Describe a grounded FAQ workflow and how you would respond when official documents do not contain the answer.",
        example:
          "I would search the official documents and only answer claims they support. If the answer is missing, say there isn't enough information and direct the student to the responsible campus office rather than inventing a policy.",
      },
    },
  },
];

export function getActivity(topic: Topic, dimension?: Dimension) {
  return dimension
    ? { ...topic.followups[dimension], dimensions: [dimension] }
    : {
        question: topic.question,
        criteria: topic.criteria,
        dimensions: topic.dimensions,
        example: topic.example,
      };
}
