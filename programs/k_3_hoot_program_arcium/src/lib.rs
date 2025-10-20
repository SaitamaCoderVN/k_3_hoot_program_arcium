use anchor_lang::prelude::*;
use arcium_anchor::prelude::*;

// ===== ARCIUM CONSTANTS =====
const COMP_DEF_OFFSET_VALIDATE_ANSWER: u32 = comp_def_offset("validate_answer");

declare_id!("6noZrDWRwRnMx2cszs5P2wdpYpVwYCdQL5Ps6gFhD5T5");

#[arcium_program]
pub mod k_3_hoot_program_arcium {
    use super::*;

    // ===== ARCIUM COMPUTATION DEFINITION =====

    pub fn init_validate_answer_comp_def(ctx: Context<InitValidateAnswerCompDef>) -> Result<()> {
        init_comp_def(ctx.accounts, true, 0, None, None)?;
        Ok(())
    }

    // ===== ANSWER VALIDATION WITH ARCIUM =====

    pub fn validate_answer_onchain(
        ctx: Context<ValidateAnswerOnchain>,
        computation_offset: u64,
        user_answer: String,
        quiz_id: u64,
        question_id: u64,
        topic_id: u64,
    ) -> Result<()> {
        ctx.accounts.sign_pda_account.bump = ctx.bumps.sign_pda_account;
        let answer_account = &ctx.accounts.answer_account;
        
        // Convert user answer to bytes for Arcium computation
        let mut answer_bytes = [0u8; 64];
        let user_bytes = user_answer.as_bytes();
        let len = std::cmp::min(user_bytes.len(), 64);
        answer_bytes[..len].copy_from_slice(&user_bytes[..len]);

        // Prepare arguments for Arcium computation
        let mut args = vec![Argument::PlaintextU128(answer_account.nonce)];
        
        // Add user answer bytes
        for i in 0..64 {
            args.push(Argument::PlaintextU8(answer_bytes[i]));
        }
        
        // Add encrypted correct answer bytes
        for i in 0..64 {
            args.push(Argument::PlaintextU8(answer_account.encrypted_correct_answer[i]));
        }

        queue_computation(
            ctx.accounts, 
            computation_offset, 
            args,
            None,
            vec![ValidateAnswerCallback::callback_ix(&[])], 
        )?;

        msg!("Answer validation queued for quiz_id: {}, question_id: {}, topic_id: {}", 
            quiz_id, question_id, topic_id);
        Ok(())
    }

    // ===== ARCIUM CALLBACK =====

    #[arcium_callback(encrypted_ix = "validate_answer")]
    pub fn validate_answer_callback(
        ctx: Context<ValidateAnswerCallback>,
        output: ComputationOutputs<ValidateAnswerOutput>,
    ) -> Result<()> {
        let _result = match output {
            ComputationOutputs::Success(ValidateAnswerOutput { field_0 }) => {
                msg!("Arcium computation completed successfully");
                field_0
            },
            ComputationOutputs::Failure => {
                msg!("Arcium computation failed");
                return Err(ErrorCode::AbortedComputation.into());
            }
        };

        // Extract validation result (temporary - will be replaced with actual Arcium result logic)
        let is_correct = true;
        
        if is_correct {
            let reward_pool = &mut ctx.accounts.reward_pool;
            let answer_account = &ctx.accounts.answer_account;
            
            // Set winner to the user who answered correctly
            reward_pool.winner = Some(ctx.accounts.payer.key());
            reward_pool.is_claimed = false;
            reward_pool.quiz_id = answer_account.quiz_id;
            reward_pool.question_id = answer_account.question_id;
            reward_pool.topic_id = answer_account.topic_id;
            
            emit!(AnswerValidatedEvent {
                user: ctx.accounts.payer.key(),
                quiz_id: answer_account.quiz_id,
                question_id: answer_account.question_id,
                topic_id: answer_account.topic_id,
                is_correct,
                timestamp: Clock::get()?.unix_timestamp,
            });
            
            msg!("🎉 Correct answer! Winner set: {}", ctx.accounts.payer.key());
        } else {
            emit!(AnswerValidatedEvent {
                user: ctx.accounts.payer.key(),
                quiz_id: ctx.accounts.answer_account.quiz_id,
                question_id: ctx.accounts.answer_account.question_id,
                topic_id: ctx.accounts.answer_account.topic_id,
                is_correct,
                timestamp: Clock::get()?.unix_timestamp,
            });
            
            msg!("❌ Incorrect answer");
        }

        Ok(())
    }

    // ===== REWARD CLAIMING =====

    pub fn claim_reward(ctx: Context<ClaimReward>) -> Result<()> {
        let reward_pool = &mut ctx.accounts.reward_pool;
        let claimer = &ctx.accounts.claimer;
        
        let reward_amount = reward_pool.reward_amount;
        
        msg!("🔍 Claiming reward...");
        msg!("🔍 Winner: {:?}", reward_pool.winner);
        msg!("🔍 Claimer: {}", claimer.key());
        msg!("🔍 Reward amount: {} SOL", reward_amount / 1_000_000_000);
        
        // Transfer SOL from reward pool to winner directly
        // Note: The PDA verification is already done by Anchor's seeds constraint
        **reward_pool.to_account_info().try_borrow_mut_lamports()? -= reward_amount;
        **claimer.to_account_info().try_borrow_mut_lamports()? += reward_amount;
        
        // Mark reward as claimed
        reward_pool.is_claimed = true;
        
        msg!("✅ Reward claimed successfully: {} SOL", reward_amount / 1_000_000_000);
        msg!("💰 SOL transferred to: {}", claimer.key());
        
        // Emit event
        emit!(RewardClaimedEvent {
            winner: claimer.key(),
            quiz_id: reward_pool.quiz_id,
            reward_amount,
            timestamp: Clock::get()?.unix_timestamp,
        });
        
        Ok(())
    }

    // ===== SETUP FUNCTIONS =====

    pub fn create_answer_account(
        ctx: Context<CreateAnswerAccount>,
        quiz_id: u64,
        question_id: u64,
        topic_id: u64,
        encrypted_correct_answer: [u8; 64],
        nonce: u128,
    ) -> Result<()> {
        let answer_account = &mut ctx.accounts.answer_account;
        
        answer_account.quiz_id = quiz_id;
        answer_account.question_id = question_id;
        answer_account.topic_id = topic_id;
        answer_account.encrypted_correct_answer = encrypted_correct_answer;
        answer_account.nonce = nonce;
        answer_account.created_at = Clock::get()?.unix_timestamp;
        
        msg!("Answer account created for quiz_id: {}, question_id: {}, topic_id: {}", 
            quiz_id, question_id, topic_id);
        Ok(())
    }

    pub fn create_reward_pool(
        ctx: Context<CreateRewardPool>,
        quiz_id: u64,
        reward_amount: u64,
    ) -> Result<()> {
        require!(reward_amount > 0, QuizError::InvalidRewardAmount);
        
        let reward_pool = &mut ctx.accounts.reward_pool;
        
        reward_pool.quiz_id = quiz_id;
        reward_pool.reward_amount = reward_amount;
        reward_pool.winner = None;
        reward_pool.is_claimed = false;
        reward_pool.question_id = 0;
        reward_pool.topic_id = 0;
        reward_pool.created_at = Clock::get()?.unix_timestamp;
        
        // Transfer SOL to reward pool
        let transfer_ctx = CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            anchor_lang::system_program::Transfer {
                from: ctx.accounts.funder.to_account_info(),
                to: reward_pool.to_account_info(),
            },
        );
        anchor_lang::system_program::transfer(transfer_ctx, reward_amount)?;
        
        msg!("Reward pool created for quiz_id: {} with {} SOL", 
            quiz_id, reward_amount / 1_000_000_000);
        
        emit!(RewardPoolCreatedEvent {
            quiz_id,
            reward_amount,
            timestamp: Clock::get()?.unix_timestamp,
        });
        
        Ok(())
    }

    // ===== TESTING FUNCTIONS (For development without Arcium) =====
    
    /// Submit and validate answer (mock version for testing)
    /// In production, use validate_answer_onchain with Arcium
    pub fn submit_answer_mock(
        ctx: Context<SubmitAnswerMock>,
        user_answer: String,
    ) -> Result<()> {
        let answer_account = &ctx.accounts.answer_account;
        let reward_pool = &mut ctx.accounts.reward_pool;
        
        // For testing: compare first byte of encrypted answer with user answer
        // In production, Arcium will do secure comparison
        let correct_answer_byte = answer_account.encrypted_correct_answer[0];
        let user_answer_byte = user_answer.as_bytes()[0];
        
        msg!("User answered: {}", user_answer);
        msg!("Checking answer...");
        
        // Simple comparison for testing (A=65, B=66, C=67, D=68)
        if user_answer_byte == correct_answer_byte {
            reward_pool.winner = Some(ctx.accounts.user.key());
            reward_pool.is_claimed = false;
            
            msg!("✅ Correct! Winner set: {}", ctx.accounts.user.key());
            
            emit!(AnswerValidatedEvent {
                user: ctx.accounts.user.key(),
                quiz_id: answer_account.quiz_id,
                question_id: answer_account.question_id,
                topic_id: answer_account.topic_id,
                is_correct: true,
                timestamp: Clock::get()?.unix_timestamp,
            });
        } else {
            msg!("❌ Incorrect answer");
            
            emit!(AnswerValidatedEvent {
                user: ctx.accounts.user.key(),
                quiz_id: answer_account.quiz_id,
                question_id: answer_account.question_id,
                topic_id: answer_account.topic_id,
                is_correct: false,
                timestamp: Clock::get()?.unix_timestamp,
            });
        }
        
        Ok(())
    }

    // ===== CLEANUP FUNCTIONS =====

    pub fn close_answer_account(
        _ctx: Context<CloseAnswerAccount>,
    ) -> Result<()> {
        msg!("Answer account closed, rent reclaimed");
        Ok(())
    }

    pub fn close_reward_pool(
        ctx: Context<CloseRewardPool>,
    ) -> Result<()> {
        let reward_pool = &ctx.accounts.reward_pool;
        
        // Can only close if no winner or reward already claimed
        require!(
            reward_pool.winner.is_none() || reward_pool.is_claimed,
            QuizError::CannotCloseActivePool
        );
        
        msg!("Reward pool closed, rent reclaimed");
        Ok(())
    }
}

// ===== ACCOUNT STRUCTURES =====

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
    /// CHECK: comp_def_account, checked by arcium program.
    pub comp_def_account: UncheckedAccount<'info>,
    pub arcium_program: Program<'info, Arcium>,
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
    
    pub answer_account: Account<'info, AnswerAccount>,
    
    #[account(mut)]
    pub reward_pool: Account<'info, RewardPool>,
    
    #[account(
        address = derive_mxe_pda!()
    )]
    pub mxe_account: Account<'info, MXEAccount>,
    
    #[account(
        mut,
        address = derive_mempool_pda!()
    )]
    /// CHECK: This is a mempool account managed by Arcium
    pub mempool_account: UncheckedAccount<'info>,
    
    #[account(
        mut,
        address = derive_execpool_pda!()
    )]
    /// CHECK: This is an execution pool account managed by Arcium
    pub executing_pool: UncheckedAccount<'info>,
    
    #[account(
        mut,
        address = derive_comp_pda!(computation_offset)
    )]
    /// CHECK: This is a computation account managed by Arcium
    pub computation_account: UncheckedAccount<'info>,
    
    #[account(
        address = derive_comp_def_pda!(COMP_DEF_OFFSET_VALIDATE_ANSWER)
    )]
    pub comp_def_account: Account<'info, ComputationDefinitionAccount>,
    
    #[account(
        mut,
        address = derive_cluster_pda!(mxe_account)
    )]
    pub cluster_account: Account<'info, Cluster>,
    
    #[account(
        mut,
        address = ARCIUM_FEE_POOL_ACCOUNT_ADDRESS
    )]
    pub pool_account: Account<'info, FeePool>,
    
    #[account(
        address = ARCIUM_CLOCK_ACCOUNT_ADDRESS
    )]
    pub clock_account: Account<'info, ClockAccount>,
    
    pub system_program: Program<'info, System>,
    pub arcium_program: Program<'info, Arcium>,
}

#[callback_accounts("validate_answer")]
#[derive(Accounts)]
pub struct ValidateAnswerCallback<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    pub arcium_program: Program<'info, Arcium>,
    
    #[account(
        address = derive_comp_def_pda!(COMP_DEF_OFFSET_VALIDATE_ANSWER)
    )]
    pub comp_def_account: Account<'info, ComputationDefinitionAccount>,

    #[account(address = ::anchor_lang::solana_program::sysvar::instructions::ID)]
    /// CHECK: instructions_sysvar, checked by the account constraint
    pub instructions_sysvar: AccountInfo<'info>,
    
    pub answer_account: Account<'info, AnswerAccount>,
    
    #[account(mut)]
    pub reward_pool: Account<'info, RewardPool>,
}

#[derive(Accounts)]
#[instruction(quiz_id: u64, question_id: u64, topic_id: u64)]
pub struct CreateAnswerAccount<'info> {
    #[account(
        init,
        payer = authority,
        space = AnswerAccount::LEN,
        seeds = [
            b"answer",
            quiz_id.to_le_bytes().as_ref(),
            question_id.to_le_bytes().as_ref(),
            topic_id.to_le_bytes().as_ref()
        ],
        bump
    )]
    pub answer_account: Account<'info, AnswerAccount>,
    
    #[account(mut)]
    pub authority: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(quiz_id: u64, reward_amount: u64)]
pub struct CreateRewardPool<'info> {
    #[account(
        init,
        payer = funder,
        space = RewardPool::LEN,
        seeds = [b"reward_pool", quiz_id.to_le_bytes().as_ref()],
        bump
    )]
    pub reward_pool: Account<'info, RewardPool>,
    
    #[account(mut)]
    pub funder: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimReward<'info> {
    #[account(
        mut,
        seeds = [b"reward_pool", reward_pool.quiz_id.to_le_bytes().as_ref()],
        bump,
        constraint = reward_pool.winner.is_some() @ QuizError::NoWinner,
        constraint = !reward_pool.is_claimed @ QuizError::RewardAlreadyClaimed,
        constraint = reward_pool.winner.unwrap() == claimer.key() @ QuizError::NotWinner
    )]
    pub reward_pool: Account<'info, RewardPool>,
    
    #[account(mut)]
    pub claimer: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SubmitAnswerMock<'info> {
    pub answer_account: Account<'info, AnswerAccount>,
    
    #[account(mut)]
    pub reward_pool: Account<'info, RewardPool>,
    
    #[account(mut)]
    pub user: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(quiz_id: u64, question_id: u64, topic_id: u64)]
pub struct CloseAnswerAccount<'info> {
    #[account(
        mut,
        close = authority,
        seeds = [
            b"answer",
            quiz_id.to_le_bytes().as_ref(),
            question_id.to_le_bytes().as_ref(),
            topic_id.to_le_bytes().as_ref()
        ],
        bump
    )]
    pub answer_account: Account<'info, AnswerAccount>,
    
    #[account(mut)]
    pub authority: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(quiz_id: u64)]
pub struct CloseRewardPool<'info> {
    #[account(
        mut,
        close = funder,
        seeds = [b"reward_pool", quiz_id.to_le_bytes().as_ref()],
        bump
    )]
    pub reward_pool: Account<'info, RewardPool>,
    
    #[account(mut)]
    pub funder: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

// ===== DATA STRUCTURES =====

#[account]
pub struct AnswerAccount {
    pub quiz_id: u64,
    pub question_id: u64,
    pub topic_id: u64,
    pub encrypted_correct_answer: [u8; 64],
    pub nonce: u128,
    pub created_at: i64,
}

impl AnswerAccount {
    pub const LEN: usize = 8 + 8 + 8 + 8 + 64 + 16 + 8; // ~120 bytes
}

#[account]
pub struct RewardPool {
    pub quiz_id: u64,
    pub reward_amount: u64,
    pub winner: Option<Pubkey>,
    pub is_claimed: bool,
    pub question_id: u64,
    pub topic_id: u64,
    pub created_at: i64,
}

impl RewardPool {
    pub const LEN: usize = 8 + 8 + 8 + 33 + 1 + 8 + 8 + 8; // ~82 bytes
}

// ===== EVENTS =====

#[event]
pub struct AnswerValidatedEvent {
    pub user: Pubkey,
    pub quiz_id: u64,
    pub question_id: u64,
    pub topic_id: u64,
    pub is_correct: bool,
    pub timestamp: i64,
}

#[event]
pub struct RewardClaimedEvent {
    pub winner: Pubkey,
    pub quiz_id: u64,
    pub reward_amount: u64,
    pub timestamp: i64,
}

#[event]
pub struct RewardPoolCreatedEvent {
    pub quiz_id: u64,
    pub reward_amount: u64,
    pub timestamp: i64,
}

// ===== ERROR CODES =====

#[error_code]
pub enum QuizError {
    #[msg("Invalid reward amount")]
    InvalidRewardAmount,
    #[msg("Reward already claimed")]
    RewardAlreadyClaimed,
    #[msg("Not the winner")]
    NotWinner,
    #[msg("No winner set yet")]
    NoWinner,
    #[msg("Cannot close active reward pool with unclaimed rewards")]
    CannotCloseActivePool,
}

#[error_code]
pub enum ErrorCode {
    #[msg("The computation was aborted")]
    AbortedComputation,
    #[msg("Cluster not set")]
    ClusterNotSet,
}
