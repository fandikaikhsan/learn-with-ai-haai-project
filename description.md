# Understanding Model: Helping AI Know What Learners Know

## Problem and target users

College students use conversational AI tools such as ChatGPT and Claude to ask about concepts, summarize readings, and solve problems. A clear explanation or a completed task can leave students unsure whether they can apply the concept independently. This project is designed for students who regularly use AI to learn.

## Project motivation

In our survey of 13 students, 8 reported using AI every day and 10 reported feeling they understood something while using AI, then realizing they could not apply it independently.

Existing AI tutors can ask questions and provide feedback. This project makes the AI's interpretation of the learner's reasoning visible and gives the learner control over its review.

## Learning interaction

Learners choose a topic or explore a curated example on LLM fundamentals. Each topic has three diagnostic activities that ask learners to explain a concept, solve a problem, and apply what they know to a new situation. The AI uses the learner's responses to estimate where the learner has demonstrated understanding and where the evidence is insufficient.

The system uses these responses to generate an Understanding Model, explain the evidence behind its assessment, and let the learner challenge a finding or answer a follow-up question. The [learner walkthrough](docs/PILOT.md) covers this complete interaction.

## Platform and interface

The browser-based prototype pairs a conversational workspace with an understanding panel. Learners explain their reasoning in the conversation and use the panel to inspect findings, see quoted evidence, and review earlier assessments.

## Connection to class

Learners remain active participants by inspecting the AI's reasoning and challenging a finding when they disagree. The design applies explainability, uncertainty, trust calibration, appropriate reliance, human control, and error recovery.

A key challenge is that the AI's learner model can be wrong. Overestimating understanding could cause the system to move on before a learner is ready, while underestimating understanding could lead to unnecessary testing or instruction. The interface shows evidence behind assessments, communicates when evidence is insufficient, and lets learners request reconsideration or provide additional evidence.

## Learning goals

We hope to learn how to design an AI system that builds and updates a model of a user's capabilities rather than simply responding to individual prompts. We also want to explore how different forms of learner behavior can serve as evidence of understanding and how an AI can communicate its assessments and uncertainty in a way that users can understand and appropriately trust.

From the interaction design side, we want to learn how giving users visibility and control over an AI's model of them affects their experience. From the technical side, we want to learn how structured LLM outputs and prompting can be used to maintain and update a learner model across multiple interactions.
## Models and data

The prototype uses the OpenAI API to generate diagnostic activities for custom topics and evaluate open-ended responses. Structured prompts and outputs represent findings across explanation, problem solving, and application. The LLM fundamentals example uses authored learning material and assessments. [Implementation and validation record](docs/VALIDATION.md)
