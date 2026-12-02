export async function saveConversation(question, answer) {
  if (!question || !answer) return;

  try {
    await fetch(process.env.GOOGLE_SCRIPT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        question: question.trim(),
        answer: answer.trim(),
      }),
    });
  } catch (error) {
    console.error("[ATLAS] Erro ao salvar conversa:", error.message);
  }
}
