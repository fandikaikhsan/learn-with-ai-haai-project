Project Title
Understanding Model: Helping AI Know What Learners Know
Problem and target user
What real-world problem are you addressing, and who is the target user?
College students increasingly use AI tools to learn, but receiving a correct answer or explanation does not necessarily mean they understand the underlying concept. Our target users are college students who regularly use AI tools such as ChatGPT for learning and coursework. 
We want to help learners better understand their learning journey (what they know, what they do not know, and where they may need additional learning). 

Why bother
Why does this matter, and where do current tools fall short?
Current AI tools are good at answering questions and explaining concepts, but 
They often focus on helping users complete the immediate task rather than evaluating whether learning actually occurred. Our preliminary user research also found that students sometimes feel they understand something while using AI, but later realize they cannot explain or apply it independently.
They are not assessing the user capabilities. Some existing AI tutors can ask questions and provide feedback, but users don’t know their position in the whole learning journey to understand that specific topic.
Currently, learning with AI relies on chatbot-based interface (especially for general AI like ChatGPT / Claude)
Existing AI tutors can ask questions and provide feedback, but we are interested in making the AI's model of the learner itself part of the interaction. Rather than relying only on correct/incorrect answers, our system will use multiple forms of evidence—such as explanation, problem solving, and application to new situations—to estimate understanding. Importantly, this assessment will be visible and correctable rather than treated as ground truth.
Your idea
What kind of application do you imagine building? Describe the interaction you have in mind. Vague is fine at this stage.

We plan to build an AI learning that proactively guide user with understanding model. Exploring any other alternative way to learn with AI. 
As the learner completes learning activities, the AI will collect different types of evidence about their understanding. For example, it might ask the learner to explain a concept in their own words, solve a problem, or apply the concept to a new situation. Based on these interactions, the system will estimate which aspects of the concept the learner understands and where there is still insufficient evidence.
The learner can then inspect the AI's assessment, see why it reached that conclusion, and challenge it if they disagree. If either the learner or AI is uncertain about an assessment, the AI can ask a targeted diagnostic question and update the Understanding Model based on the response.
The core interaction is:
Learner responds → AI collects evidence → Understanding Model updates → Learner sees the assessment → Learner agrees or disagrees → AI tests uncertain areas → Model updates
Reach goal
If everything goes well, what's the best possible version of this?
Our reach goal is a dynamic Understanding Model that updates across a longer learning session and tracks multiple dimensions of understanding, such as explanation, problem solving, and application to new situations.
The AI would identify where it lacks enough evidence, decide what type of diagnostic activity would be most useful next, and adapt future interactions accordingly. The learner could inspect and challenge individual assessments, and the system would update its model based on both new performance and learner feedback.
Minimum goal
If things go badly, what's the minimum you'd still be able to turn in?
Our minimum goal is a working prototype for one predefined learning topic. A learner will complete 3–5 diagnostic activities that test different forms of understanding, such as explaining a concept, solving a problem, and applying it to a new situation.
The system will use these responses to generate a simple Understanding Model, explain the evidence behind its assessment, and allow the learner to challenge at least one assessment and complete an additional diagnostic question. We will pilot the complete interaction with at least one user.
Platform, interface and interaction
What form will your system take, and how will a user interact with it?
We plan to build a browser-based web application with two main components: a conversational learning/testing interface and an Understanding Model dashboard.
The conversational interface will allow learners to answer questions, explain their reasoning, and complete diagnostic activities. The dashboard will visualize what the AI currently believes the learner understands, where more evidence is needed, and why it reached those conclusions. Learners will also be able to challenge an assessment and provide additional evidence of their understanding.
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
For the minimum version, we will use a predefined learning topic and curated learning content rather than depending on a large external educational dataset. We may use a lightweight database to maintain the learner model across interactions. We will document all prompts and clearly identify what we build ourselves versus what comes from existing models or libraries, as required by the course.
