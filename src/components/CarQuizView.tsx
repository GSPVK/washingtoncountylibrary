import { useEffect, useState } from 'react';
import { Award, Car, CheckCircle2, RotateCcw, X, XCircle } from 'lucide-react';
import {
  calculateQuizScore,
  createShuffledQuiz,
  getOptionFeedback,
  getQuizResultSummary,
  ShuffledCarQuizQuestion,
} from '../engine/carQuiz';
import { getCarImageUrl } from '../utils/optionalAssets';

export function CarQuizView() {
  const [questions, setQuestions] = useState<ShuffledCarQuizQuestion[]>(() =>
    createShuffledQuiz()
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [modalOpen, setModalOpen] = useState(false);

  const total = questions.length;
  const currentQuestion = questions[currentIndex];
  const selectedAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;
  const answeredCount = Object.keys(answers).length;
  const allAnswered = answeredCount === total;
  const score = calculateQuizScore(questions, answers);
  const result = getQuizResultSummary(score, total);

  const feedback =
    currentQuestion && selectedAnswer
      ? getOptionFeedback(currentQuestion, selectedAnswer)
      : null;

  const carImageUrl = currentQuestion ? getCarImageUrl(currentQuestion.answer) : null;
  const isLastQuestion = currentIndex === total - 1;

  useEffect(() => {
    if (!modalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalOpen]);

  const handleSelectOption = (option: string) => {
    if (!currentQuestion || selectedAnswer !== undefined) return;
    setAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: option,
    }));
  };

  const handleNext = () => {
    if (isLastQuestion) {
      setModalOpen(true);
      return;
    }
    setCurrentIndex((prev) => Math.min(total - 1, prev + 1));
  };

  const handleRestart = () => {
    setQuestions(createShuffledQuiz());
    setCurrentIndex(0);
    setAnswers({});
    setModalOpen(false);
  };

  return (
    <section data-testid="car-quiz-section" className="space-y-3.5">
      {/* Header */}
      <div className="border-b-2 border-[#cc0000] pb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-editorial text-base font-bold text-[#000066] flex items-center gap-1.5">
            <Car className="h-4 w-4 text-[#cc0000]" aria-hidden="true" />
            Classic Auto Photo Quiz — Oak Street Auto Market
          </h2>
          <p className="text-[11px] text-[#4b5e77]">
            Identify all 5 classic Lada models shown below. Questions and answer choices are shuffled every run.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRestart}
          className="wcpl-button inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Restart Quiz
        </button>
      </div>

      {/* Progress bar (classic retro box) */}
      <div className="wcpl-panel-box bg-[#f3f7fc] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-bold text-[#000066] tabular-nums">
          Question {currentIndex + 1} of {total}
        </span>
        <div className="flex items-center gap-1" aria-label="Quiz progress">
          {questions.map((q, idx) => {
            const ans = answers[q.id];
            const dotClass =
              ans === undefined
                ? idx === currentIndex
                  ? 'bg-[#1c4c91] border-[#0b244a]'
                  : 'bg-[#dde6f2] border-[#9fb2c9]'
                : ans === q.answer
                  ? 'bg-[#2a8f43] border-[#1b5e2c]'
                  : 'bg-[#cc2a2a] border-[#7a1616]';
            return (
              <span
                key={q.id}
                className={`inline-block h-3 w-5 border ${dotClass}`}
                title={`Question ${idx + 1}`}
              />
            );
          })}
        </div>
        <span className="text-[#33465f] tabular-nums">
          Score so far: <strong>{score}</strong> / {answeredCount}
        </span>
      </div>

      {/* Active Question Panel */}
      {currentQuestion && (
        <div className="wcpl-panel-box overflow-hidden">
          <div className="wcpl-panel-header px-3 py-1.5 flex items-center justify-between text-[11.5px] font-bold text-white">
            <span>What car is shown in this image?</span>
            <span className="font-terminal text-[10.5px] font-normal text-[#dbeafe]">
              Figure {currentIndex + 1} of {total}
            </span>
          </div>

          <div className="p-3.5 space-y-3 bg-[#fcfdff]">
            {/* Image frame */}
            <figure className="m-0 border-2 [border-style:inset] border-[#9fb2c9] bg-[#e9eff6] p-2">
              {carImageUrl ? (
                <img
                  src={carImageUrl}
                  alt={`Classic car photograph ${currentIndex + 1} of ${total}`}
                  className="mx-auto block max-h-[340px] w-full object-contain bg-[#111827] border border-[#7c92ad]"
                />
              ) : (
                <div
                  data-testid="car-quiz-image-placeholder"
                  className="flex min-h-[220px] flex-col items-center justify-center border border-dashed border-[#7c92ad] bg-[#f4f7fb] px-4 py-8 text-center text-[#33465f]"
                >
                  <Car className="h-10 w-10 text-[#6d85a3] mb-2" aria-hidden="true" />
                  <p className="font-editorial text-[13px] font-bold text-[#000066]">
                    Photograph not yet loaded
                  </p>
                  <p className="mt-1 font-terminal text-[10.5px] text-[#4b5e77]">
                    Expected file: {currentQuestion.imagePath}
                  </p>
                </div>
              )}
              <figcaption className="mt-1.5 text-center text-[10.5px] italic text-[#4b5e77]">
                Courtesy of Oak Street Auto Market Archive · Plate #{currentIndex + 1}
              </figcaption>
            </figure>

            {/* 4 answer options */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Answer choices">
              {currentQuestion.options.map((option) => {
                const isSelected = selectedAnswer === option;
                const isCorrectOption = option === currentQuestion.answer;
                const revealed = selectedAnswer !== undefined;

                let stateClasses = 'wcpl-button text-[#11223b]';
                if (revealed) {
                  if (isCorrectOption) {
                    stateClasses =
                      'border-2 border-[#1f7a38] bg-[#e6f6ea] text-[#11421e] font-bold';
                  } else if (isSelected && !isCorrectOption) {
                    stateClasses =
                      'border-2 border-[#b01c1c] bg-[#fdeaea] text-[#6e1111] font-bold';
                  } else {
                    stateClasses =
                      'border-2 border-[#c2cede] bg-[#eef2f7] text-[#64748b]';
                  }
                }

                return (
                  <button
                    key={option}
                    type="button"
                    disabled={revealed}
                    onClick={() => handleSelectOption(option)}
                    className={`flex items-center justify-between px-3 py-2 text-left text-[12.5px] font-bold transition-none ${stateClasses} ${
                      revealed ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    <span>Lada {option}</span>
                    {revealed && isCorrectOption && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1f7a38]" aria-hidden="true" />
                    )}
                    {revealed && isSelected && !isCorrectOption && (
                      <XCircle className="h-4 w-4 shrink-0 text-[#b01c1c]" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Immediate explanation box */}
            {feedback && (
              <div
                data-testid="car-quiz-feedback"
                className={`border-2 p-2.5 text-[11.5px] leading-relaxed ${
                  feedback.isCorrect
                    ? 'border-[#2d8a47] bg-[#effaf2] text-[#123d1e]'
                    : 'border-[#b83232] bg-[#fff4f4] text-[#4f1111]'
                }`}
              >
                <p className="font-bold flex items-center gap-1.5">
                  {feedback.isCorrect ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1f7a38]" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-[#b01c1c]" aria-hidden="true" />
                  )}
                  <span>{feedback.title}</span>
                </p>
                <p className="mt-1">{feedback.explanation}</p>
              </div>
            )}

            {/* Action row */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dotted border-[#aebfd4] pt-2.5">
              <span className="text-[10.5px] text-[#4b5e77]">
                {feedback
                  ? isLastQuestion
                    ? 'All 5 questions complete — open your score summary.'
                    : 'Review the note above, then continue to the next photograph.'
                  : 'Select one of the four Lada models above to check your answer.'}
              </span>
              <div className="flex items-center gap-2">
                {allAnswered && !modalOpen && (
                  <button
                    type="button"
                    onClick={() => setModalOpen(true)}
                    className="wcpl-button-gold px-3 py-1 text-[11.5px] font-bold cursor-pointer"
                  >
                    View Results
                  </button>
                )}
                {feedback && (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="wcpl-button-primary px-3 py-1 text-[11.5px] font-bold cursor-pointer"
                  >
                    {isLastQuestion ? 'Finish Quiz »' : 'Next Question »'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sponsor disclaimer */}
      <p className="border-2 [border-style:groove] border-[#9ab0c9] bg-[#f3f7fc] px-3 py-2 text-[10.5px] text-[#33465f]">
        <strong>Sponsored community feature</strong> · Oak Street Auto Market · Sales Department: (555) 032-0710 · sales@oakstreetautomarket.org
      </p>

      {/* Late-2000s Result Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="car-quiz-result-title"
          data-testid="car-quiz-result-modal"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="wcpl-portal-shell w-full max-w-md bg-[#ece9d8] text-[#111827]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Title Bar */}
            <div className="wcpl-panel-header px-3 py-1.5 flex items-center justify-between text-[12px] font-bold text-white">
              <span id="car-quiz-result-title">
                Quiz Results — WCPL Classic Auto Challenge
              </span>
              <button
                type="button"
                aria-label="Close quiz results"
                onClick={() => setModalOpen(false)}
                className="wcpl-button flex h-5 w-5 items-center justify-center p-0 text-[#111827] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3 bg-[#f3f6fb]">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center border-2 [border-style:outset] border-[#b7c4d6] bg-[#fffdf0]">
                  <Award className="h-6 w-6 text-[#cc9900]" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-editorial text-[16px] font-bold text-[#000066]">
                    You scored {result.score} out of {result.total}
                  </p>
                  <p className="text-[11.5px] font-bold text-[#cc0000]">
                    {result.heading}
                  </p>
                </div>
              </div>

              <p className="whitespace-pre-line border-2 [border-style:inset] border-[#b6c6da] bg-white p-2.5 text-[11.5px] leading-relaxed text-[#1a2432]">
                {result.message}
              </p>

              {/* Quick summary table */}
              <div className="border border-[#a9bad0] bg-white text-[10.5px]">
                {questions.map((q, idx) => {
                  const picked = answers[q.id];
                  const ok = picked === q.answer;
                  return (
                    <div
                      key={q.id}
                      className="flex items-center justify-between border-b border-dotted border-[#cdd8e6] px-2.5 py-1 last:border-b-0 tabular-nums"
                    >
                      <span className="text-[#33465f]">
                        #{idx + 1}: Lada <strong>{q.answer}</strong>
                      </span>
                      <span className={ok ? 'font-bold text-[#1f7a38]' : 'font-bold text-[#b01c1c]'}>
                        {ok ? 'Correct' : `Picked ${picked ?? '—'}`}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRestart}
                  className="wcpl-button-primary inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-bold cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Try Again
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="wcpl-button px-3 py-1 text-[11.5px] font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
