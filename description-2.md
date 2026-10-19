Project Title
Understanding Model: Helping AI Know What Learners Know

Problem and target user
What real-world problem are you addressing, who is the target user?

Our target users are college students who regularly use conversational AI as a learning tool. Currently, college students increasingly use conversational AI like ChatGPT and Claude to learn new things by asking concepts, summarizing readings, or solving problems. However, even with a clear explanation or completing a task, it does not mean that students can apply the concept independently later. 

Why Bother
Why does this matter, and where do current tools fall short?

From our initial survey, we found 13 students reported this is a real issue, with 8 respondents using AI every day, and 10 out of 13 said they had experience feeling like they understood AI but realized that they couldn't apply it independently.

Existing AI tutors can ask questions and provide feedback, but we are interested in making the AI's model of the learner itself part of the interaction and evaluating whether learning actually occurred.

Your Idea
What kind of application do you imagine building? Describe the interaction you have in mind. Vague is fine at this stage.

We imagine an AI-powered understanding check that has an interaction to demonstrate their understanding in several ways, like (1) proactively asking students to explain the concept, (2) assessing user capabilities, (3) illustrates the capabilities of users.

As the learner completes learning activities, the AI will collect different types of evidence about their understanding. Based on the interactions, the system will estimate which aspects of the concept the learner understands and where there is still insufficient evidence.

Reach Goal
If everything goes well, what’s the best possible version of this

At minimum, we build a working prototype for one predefined learning topic. A learner will complete 3 diagnostic activities that test different forms of understanding, such as explaining a concept, solving a problem, and applying it to a new situation.

The system will use these responses to generate a simple Understanding Model, explain the evidence behind its assessment, and allow the learner to challenge at least one assessment and complete an additional diagnostic question. We will pilot the complete interaction with at least one user.

Platform, interface and interaction
What form will your system take, and how will a user interact with it?

The conversational interface (similar to ChatGPT or Claude) that allow learners to interact with AI to answer questions, explain reasoning, and complete diagnostic activities that provide additional visualization of what the AI believes the learner understands and where more evidence is needed. We plan to build the platform as a browser-based web application.

Connection to class
Where does the human fit, and which class concepts will you apply?

The learner remains an active participant rather than simply receiving an AI-generated judgment. We will focus on explainability, uncertainty, trust calibration, appropriate reliance, human control, and error recovery.

A key challenge is that the AI's learner model can itself be wrong. Overestimating understanding could cause the system to move on before a learner is ready, while underestimating understanding could lead to unnecessary testing or instruction. To address these errors, the system will show evidence behind its assessments, communicate when evidence is insufficient, and allow learners to challenge the AI and provide additional evidence.

This creates a two-way interaction: the AI evaluates the learner's understanding, while the learner can also evaluate and correct the AI's understanding of them.


Learning goals
What do you each hope to learn from doing this? Ideally tied to specific parts of the project.

We hope to learn how to design an AI system that builds and updates a model of a user's capabilities rather than simply responding to individual prompts. We also want to explore how different forms of learner behavior can serve as evidence of understanding and how an AI can communicate its assessments and uncertainty in a way that users can understand and appropriately trust.

From the interaction design side, we want to learn how giving users visibility and control over an AI's model of them affects their experience. From the technical side, we want to learn how structured LLM outputs and prompting can be used to maintain and update a learner model across multiple interactions.


Models, APIs, or data you expect to use

We expect to use an existing LLM API such as OpenAI GPT or Google Gemini to generate diagnostic activities and evaluate learners' open-ended responses. We will use structured prompts and outputs to represent the learner's understanding across dimensions such as explanation, problem solving, and application.
