use arcis_imports::*;

#[encrypted]
mod circuits {
    use arcis_imports::*;

    // ===== SIMPLE QUIZ ANSWER VALIDATION =====
    // Validates if user's answer matches the correct answer
    // Both inputs are encrypted, comparison happens in MPC
    
    pub struct QuizAnswer {
        user_answer: u8,      // User's selected answer (A=0, B=1, C=2, D=3)
        correct_answer: u8,   // Correct answer (A=0, B=1, C=2, D=3)
    }

    #[instruction]
    pub fn validate_answer(input_ctxt: Enc<Shared, QuizAnswer>) -> bool {
        let input = input_ctxt.to_arcis();
        
        // Compare answers and return plaintext result
        let is_correct = input.user_answer == input.correct_answer;
        is_correct.reveal()
    }

    // ===== ADVANCED: TEXT ANSWER VALIDATION =====
    // For text-based answers (up to 32 bytes)
    
    pub struct TextAnswer {
        user_answer: [u8; 32],
        correct_answer: [u8; 32],
    }

    #[instruction]
    pub fn validate_text_answer(input_ctxt: Enc<Shared, TextAnswer>) -> bool {
        let input = input_ctxt.to_arcis();
        
        let mut is_correct = true;
        
        // Compare all bytes
        for i in 0..32 {
            if input.user_answer[i] != input.correct_answer[i] {
                is_correct = false;
            }
        }
        
        is_correct.reveal()
    }
}
