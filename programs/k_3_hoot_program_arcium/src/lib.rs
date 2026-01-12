use anchor_lang::prelude::*;
use arcium_anchor::prelude::*;

// ===== ARCIUM CONSTANTS =====
const COMP_DEF_OFFSET_VALIDATE_ANSWER: u32 = comp_def_offset("validate_answer");

declare_id!("24MqGK5Ei8aKG6fCK8Ym36cHy1UvYD3zicRHWaEpekz4");

#[arcium_program]
pub mod k_3_hoot_program_arcium {
    use super::*;

    // ===== ARCIUM INITIALIZATION =====

    pub fn init_validate_answer_comp_def(ctx: Context<InitValidateAnswerCompDef>) -> Result<()> {
        init_comp_def(ctx.accounts, true, 0, None, None)?;
        Ok(())
    }

    // ===== QUIZ MANAGEMENT =====

    pub fn create_quiz_set(
        ctx: Context<CreateQuizSet>, 
        name: String,
        question_count: u8,
        unique_id: u8,
        reward_amount: u64,
    ) -> Result<()> {
        require!(name.len() > 0 && name.len() <= 100, QuizError::InvalidName);
        require!(question_count > 0 && question_count <= 50, QuizError::InvalidQuestionCount);
        require!(reward_amount > 0, QuizError::InvalidRewardAmount);

        let quiz_set = &mut ctx.accounts.quiz_set;
        quiz_set.authority = ctx.accounts.authority.key();
        quiz_set.name = name;
        quiz_set.question_count = question_count;
        quiz_set.created_at = Clock::get()?.unix_timestamp;
        quiz_set.is_initialized = false;
        quiz_set.reward_amount = reward_amount;
        quiz_set.is_reward_claimed = false;
        quiz_set.winner = None;
        quiz_set.correct_answers_count = 0;
        quiz_set.unique_id = unique_id;

        // Transfer SOL to vault
        let transfer_ctx = CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            anchor_lang::system_program::Transfer {
                from: ctx.accounts.authority.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
        );
        anchor_lang::system_program::transfer(transfer_ctx, reward_amount)?;

        msg!("Quiz set '{}' created with {} questions and {} lamports reward", 
             quiz_set.name, quiz_set.question_count, reward_amount);
        Ok(())
    }

    pub fn add_encrypted_question_block(
        ctx: Context<AddEncryptedQuestionBlock>,
        question_index: u8,
        encrypted_correct_answer: [u8; 32],  // Encrypted answer using RescueCipher
        arcium_pubkey: [u8; 32],
        nonce: u128,
    ) -> Result<()> {
        let quiz_set = &mut ctx.accounts.quiz_set;
        require!(quiz_set.authority == ctx.accounts.authority.key(), QuizError::Unauthorized);
        require!(question_index > 0 && question_index <= quiz_set.question_count, QuizError::InvalidQuestionIndex);
        require!(!quiz_set.is_initialized, QuizError::QuizSetAlreadyInitialized);

        let question_block = &mut ctx.accounts.question_block;
        question_block.quiz_set = quiz_set.key();
        question_block.question_index = question_index as u32;
        question_block.encrypted_correct_answer = encrypted_correct_answer;
        question_block.arcium_pubkey = arcium_pubkey;
        question_block.nonce = nonce;
        question_block.created_at = Clock::get()?.unix_timestamp;

        // Mark as initialized when last question is added
        if question_index == quiz_set.question_count {
            quiz_set.is_initialized = true;
        }

        msg!("Question {} added with encrypted answer", question_index);
        Ok(())
    }

    // ===== PLAYER INITIALIZATION =====

    pub fn init_player_answer(ctx: Context<InitPlayerAnswer>) -> Result<()> {
        let player_answer = &mut ctx.accounts.player_answer;
        let quiz_set = &ctx.accounts.quiz_set;

        player_answer.quiz_set = quiz_set.key();
        player_answer.player = ctx.accounts.player.key();
        player_answer.total_score = 0;
        player_answer.correct_count = 0;
        player_answer.last_updated = Clock::get()?.unix_timestamp;

        msg!("Player answer account initialized for {}", ctx.accounts.player.key());
        Ok(())
    }

    // ===== ARCIUM ANSWER VALIDATION =====

    pub fn validate_answer_onchain(
        ctx: Context<ValidateAnswerOnchain>,
        computation_offset: u64,
        encrypted_user_answer: [u8; 32],  // User's encrypted answer (0-3 for A/B/C/D)
        pub_key: [u8; 32],                // x25519 public key for encryption
        nonce: u128,                       // Nonce for encryption
        question_index: u8,
    ) -> Result<()> {
        ctx.accounts.sign_pda_account.bump = ctx.bumps.sign_pda_account;
        let question_block = &ctx.accounts.question_block;
        let quiz_set = &ctx.accounts.quiz_set;
        
        require!(quiz_set.is_initialized, QuizError::QuizNotInitialized);
        require!(question_index > 0 && question_index <= quiz_set.question_count, QuizError::InvalidQuestionIndex);

        // Build arguments for Arcium MPC computation following docs pattern
        // ArcisPubkey and Nonce are SHARED for all encrypted inputs
        let args = vec![
            Argument::ArcisPubkey(pub_key),
            Argument::PlaintextU128(nonce),
            Argument::EncryptedU8(encrypted_user_answer),
            Argument::EncryptedU8(question_block.encrypted_correct_answer),
        ];

        queue_computation(
            ctx.accounts,
            computation_offset,
            args,
            None,
            vec![], // TODO: Callbacks will be added in future version
        )?;

        msg!("Answer validation queued for question {}", question_index);
        msg!("NOTE: Use update_player_score instruction after getting MPC result");
        Ok(())
    }

    // ===== ARCIUM CALLBACK (Disabled - use update_player_score instead) =====

    // TODO: Re-enable when Arcium v0.3.0 callback mechanism is clarified
    //
    // #[arcium_callback(encrypted_ix = "validate_answer")]
    // pub fn validate_answer_callback(
    //     ctx: Context<ValidateAnswerCallback>,
    //     output: ComputationOutputs<ValidateAnswerOutput>,
    // ) -> Result<()> {
    //     let result = match output {
    //         ComputationOutputs::Success(ValidateAnswerOutput { field_0 }) => {
    //             msg!("Arcium computation completed successfully");
    //             field_0
    //         },
    //         ComputationOutputs::Failure => {
    //             msg!("Arcium computation failed");
    //             return Err(ErrorCode::AbortedComputation.into());
    //         }
    //     };
    //
    //     let is_correct = result;
    //     let player = ctx.accounts.user.key();
    //     let player_answer = &mut ctx.accounts.player_answer;
    //
    //     if is_correct {
    //         let points = 100;
    //         player_answer.total_score += points;
    //         player_answer.correct_count += 1;
    //         player_answer.last_updated = Clock::get()?.unix_timestamp;
    //
    //         msg!("✅ Player {} answered correctly! Score: {}", player, player_answer.total_score);
    //     } else {
    //         msg!("❌ Player {} answered incorrectly", player);
    //     }
    //
    //     Ok(())
    // }

    // ===== MULTIPLAYER GAME MANAGEMENT =====

    /// Finalize game and determine winner based on highest score
    pub fn finalize_game(ctx: Context<FinalizeGame>) -> Result<()> {
        let quiz_set = &mut ctx.accounts.quiz_set;
        require!(quiz_set.is_initialized, QuizError::QuizNotInitialized);
        
        // In a full implementation, you'd iterate through all player_answer accounts
        // and find the one with highest score. For now, we use the winner field
        // which should be set by the frontend after checking all players.
        
        msg!("Game finalized. Winner: {:?}", quiz_set.winner);
        Ok(())
    }

    /// Update player's on-chain score (called by frontend after Arcium validation)
    pub fn update_player_score(
        ctx: Context<UpdatePlayerScore>,
        question_index: u8,
        is_correct: bool,
    ) -> Result<()> {
        let player_answer = &mut ctx.accounts.player_answer;
        let quiz_set = &ctx.accounts.quiz_set;

        require!(player_answer.quiz_set == quiz_set.key(), QuizError::Unauthorized);
        require!(question_index > 0 && question_index <= quiz_set.question_count, QuizError::InvalidQuestionIndex);

        if is_correct {
            player_answer.total_score += 100; // Points per correct answer
            player_answer.correct_count += 1;

            // Auto-set winner if player answered all questions correctly
            if player_answer.correct_count == quiz_set.question_count && quiz_set.winner.is_none() {
                let quiz_set = &mut ctx.accounts.quiz_set;
                quiz_set.winner = Some(player_answer.player);
                quiz_set.is_initialized = true;
                msg!("🏆 Winner set: {}", player_answer.player);
            }
        }

        player_answer.last_updated = Clock::get()?.unix_timestamp;

        msg!("Player {} score updated: {}", player_answer.player, player_answer.total_score);
        Ok(())
    }

    // ===== REWARD CLAIMING =====

    pub fn claim_reward(ctx: Context<ClaimReward>) -> Result<()> {
        let quiz_set = &mut ctx.accounts.quiz_set;
        let vault = &ctx.accounts.vault;
        let claimer = &ctx.accounts.claimer;
        
        let reward_amount = quiz_set.reward_amount;
        
        // Transfer lamports from vault to winner
        **vault.to_account_info().try_borrow_mut_lamports()? -= reward_amount;
        **claimer.to_account_info().try_borrow_mut_lamports()? += reward_amount;
        
        // Mark reward as claimed
        quiz_set.is_reward_claimed = true;
        
        msg!("✅ Reward claimed: {} lamports", reward_amount);
        Ok(())
    }
}

// ===== ACCOUNT STRUCTURES =====

#[derive(Accounts)]
#[instruction(name: String, question_count: u8, unique_id: u8, reward_amount: u64)]
pub struct CreateQuizSet<'info> {
    #[account(
        init,
        payer = authority,
        space = QuizSet::LEN,
        seeds = [b"quiz_set", authority.key().as_ref(), &[unique_id]],
        bump
    )]
    pub quiz_set: Account<'info, QuizSet>,
    
    #[account(
        init,
        payer = authority,
        space = 0,
        seeds = [b"vault", quiz_set.key().as_ref()],
        bump
    )]
    /// CHECK: Vault for storing SOL rewards
    pub vault: UncheckedAccount<'info>,
    
    #[account(mut)]
    pub authority: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(question_index: u8)]
pub struct AddEncryptedQuestionBlock<'info> {
    #[account(
        init,
        payer = authority,
        space = QuestionBlock::LEN,
        seeds = [
            b"question_block",
            quiz_set.key().as_ref(),
            &[question_index]
        ],
        bump
    )]
    pub question_block: Account<'info, QuestionBlock>,
    
    #[account(mut)]
    pub quiz_set: Account<'info, QuizSet>,
    
    #[account(mut)]
    pub authority: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitPlayerAnswer<'info> {
    #[account(
        init,
        payer = player,
        space = PlayerAnswer::LEN,
        seeds = [b"player_answer", quiz_set.key().as_ref(), player.key().as_ref()],
        bump
    )]
    pub player_answer: Account<'info, PlayerAnswer>,

    pub quiz_set: Account<'info, QuizSet>,

    #[account(mut)]
    pub player: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[queue_computation_accounts("validate_answer", payer)]
#[derive(Accounts)]
#[instruction(computation_offset: u64)]
pub struct ValidateAnswerOnchain<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    #[account(
        init_if_needed,
        space = 9,
        payer = payer,
        seeds = [&SIGN_PDA_SEED],
        bump,
        address = derive_sign_pda!(),
    )]
    pub sign_pda_account: Account<'info, SignerAccount>,
    
    pub question_block: Account<'info, QuestionBlock>,
    pub quiz_set: Account<'info, QuizSet>,
    
    #[account(
        address = derive_mxe_pda!()
    )]
    pub mxe_account: Box<Account<'info, MXEAccount>>,
    
    #[account(
        mut,
        address = derive_mempool_pda!()
    )]
    /// CHECK: Arcium mempool account
    pub mempool_account: UncheckedAccount<'info>,
    
    #[account(
        mut,
        address = derive_execpool_pda!()
    )]
    /// CHECK: Arcium execution pool account
    pub executing_pool: UncheckedAccount<'info>,
    
    #[account(
        mut,
        address = derive_comp_pda!(computation_offset)
    )]
    /// CHECK: Arcium computation account
    pub computation_account: UncheckedAccount<'info>,
    
    #[account(
        address = derive_comp_def_pda!(COMP_DEF_OFFSET_VALIDATE_ANSWER)
    )]
    pub comp_def_account: Box<Account<'info, ComputationDefinitionAccount>>,
    
    #[account(
        mut,
        address = derive_cluster_pda!(mxe_account)
    )]
    pub cluster_account: Box<Account<'info, Cluster>>,

    #[account(
        mut,
        address = ARCIUM_FEE_POOL_ACCOUNT_ADDRESS
    )]
    pub pool_account: Box<Account<'info, FeePool>>,
    
    #[account(
        address = ARCIUM_CLOCK_ACCOUNT_ADDRESS
    )]
    pub clock_account: Box<Account<'info, ClockAccount>>,
    
    pub system_program: Program<'info, System>,
    pub arcium_program: Program<'info, Arcium>,
}

#[derive(Accounts)]
pub struct ValidateAnswerCallback<'info> {
    pub arcium_program: Program<'info, Arcium>,

    #[account(
        address = derive_comp_def_pda!(COMP_DEF_OFFSET_VALIDATE_ANSWER)
    )]
    pub comp_def_account: Box<Account<'info, ComputationDefinitionAccount>>,

    #[account(address = ::anchor_lang::solana_program::sysvar::instructions::ID)]
    /// CHECK: instructions_sysvar
    pub instructions_sysvar: AccountInfo<'info>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub question_block: Account<'info, QuestionBlock>,

    #[account(mut)]
    pub quiz_set: Account<'info, QuizSet>,

    #[account(mut)]
    pub player_answer: Account<'info, PlayerAnswer>,

    pub system_program: Program<'info, System>,
}

#[init_computation_definition_accounts("validate_answer", payer)]
#[derive(Accounts)]
pub struct InitValidateAnswerCompDef<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    
    #[account(
        mut,
        address = derive_mxe_pda!()
    )]
    pub mxe_account: Box<Account<'info, MXEAccount>>,
    
    #[account(mut)]
    /// CHECK: comp_def_account, checked by arcium program
    pub comp_def_account: UncheckedAccount<'info>,
    
    pub arcium_program: Program<'info, Arcium>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimReward<'info> {
    #[account(
        mut,
        seeds = [b"quiz_set", quiz_set.authority.as_ref(), &[quiz_set.unique_id]],
        bump,
        constraint = quiz_set.is_initialized @ QuizError::QuizNotInitialized,
        constraint = quiz_set.winner.is_some() @ QuizError::NoWinner,
        constraint = !quiz_set.is_reward_claimed @ QuizError::RewardAlreadyClaimed,
        constraint = quiz_set.winner.unwrap() == claimer.key() @ QuizError::NotWinner
    )]
    pub quiz_set: Account<'info, QuizSet>,
    
    #[account(
        mut,
        seeds = [b"vault", quiz_set.key().as_ref()],
        bump
    )]
    /// CHECK: Vault for storing SOL rewards
    pub vault: UncheckedAccount<'info>,
    
    #[account(mut)]
    pub claimer: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FinalizeGame<'info> {
    #[account(
        mut,
        seeds = [b"quiz_set", quiz_set.authority.as_ref(), &[quiz_set.unique_id]],
        bump,
        constraint = quiz_set.is_initialized @ QuizError::QuizNotInitialized
    )]
    pub quiz_set: Account<'info, QuizSet>,
    
    #[account(mut)]
    pub authority: Signer<'info>,
}

#[derive(Accounts)]
#[instruction(question_index: u8)]
pub struct UpdatePlayerScore<'info> {
    #[account(
        mut,
        seeds = [b"quiz_set", quiz_set.authority.as_ref(), &[quiz_set.unique_id]],
        bump
    )]
    pub quiz_set: Account<'info, QuizSet>,
    
    #[account(
        mut,
        seeds = [b"player_answer", quiz_set.key().as_ref(), player.key().as_ref()],
        bump
    )]
    pub player_answer: Account<'info, PlayerAnswer>,
    
    /// CHECK: Player whose score is being updated
    pub player: AccountInfo<'info>,
    
    #[account(mut)]
    pub updater: Signer<'info>,
}

// ===== DATA STRUCTURES =====

#[account]
pub struct QuizSet {
    pub authority: Pubkey,           // Creator of the quiz
    pub name: String,                 // Quiz name
    pub question_count: u8,           // Number of questions
    pub created_at: i64,              // Creation timestamp
    pub is_initialized: bool,         // All questions added?
    pub reward_amount: u64,           // Reward in lamports
    pub is_reward_claimed: bool,      // Has reward been claimed?
    pub winner: Option<Pubkey>,       // Winner's address
    pub correct_answers_count: u8,    // Correct answers so far
    pub unique_id: u8,                // Unique ID for PDA
}

impl QuizSet {
    pub const LEN: usize = 8 + 32 + 4 + 100 + 1 + 8 + 1 + 8 + 1 + 33 + 1 + 1;
}

#[account]
pub struct QuestionBlock {
    pub quiz_set: Pubkey,                      // Parent quiz set
    pub question_index: u32,                    // Question number
    pub encrypted_correct_answer: [u8; 32],     // Encrypted answer (0-3 for A/B/C/D)
    pub arcium_pubkey: [u8; 32],               // Public key used for encryption
    pub nonce: u128,                            // Nonce for encryption
    pub created_at: i64,                        // Creation timestamp
}

impl QuestionBlock {
    pub const LEN: usize = 8 + 32 + 4 + 32 + 32 + 16 + 8;
}

#[account]
pub struct PlayerAnswer {
    pub quiz_set: Pubkey,              // Parent quiz set
    pub player: Pubkey,                // Player's wallet address
    pub total_score: u64,              // Total score (points)
    pub correct_count: u8,             // Number of correct answers
    pub last_updated: i64,             // Last update timestamp
}

impl PlayerAnswer {
    pub const LEN: usize = 8 + 32 + 32 + 8 + 1 + 8;
}

// ===== ERROR CODES =====

#[error_code]
pub enum QuizError {
    #[msg("Invalid quiz name")]
    InvalidName,
    #[msg("Invalid question count (must be 1-50)")]
    InvalidQuestionCount,
    #[msg("Invalid question index")]
    InvalidQuestionIndex,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Quiz set already initialized")]
    QuizSetAlreadyInitialized,
    #[msg("Invalid reward amount")]
    InvalidRewardAmount,
    #[msg("Quiz not initialized")]
    QuizNotInitialized,
    #[msg("No winner yet")]
    NoWinner,
    #[msg("Reward already claimed")]
    RewardAlreadyClaimed,
    #[msg("Not the winner")]
    NotWinner,
}

#[error_code]
pub enum ErrorCode {
    #[msg("The computation was aborted")]
    AbortedComputation,
    #[msg("Cluster not set")]
    ClusterNotSet,
}
