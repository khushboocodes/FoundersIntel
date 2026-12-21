import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, AlertCircle, Mic, MicOff, RotateCcw, Send, Volume2 } from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import { Progress } from "./ui/progress";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { toast } from "sonner";

interface EvaluationResult {
  scores: {
    overall: number;
    confidence: number;
    clarity: number;
    traction: number;
    risk: number;
  };
  strongPoints: string[];
  missedPoints: string[];
  verdict: "Pass" | "Dig deeper" | "Strong interest";
  feedback: string;
  followUpQuestion: string;
  stage: string;
  turnNumber: number;
}

interface SessionTurn {
  question: string;
  answer: string;
  verdict: string;
  overall: number;
}

interface EvaluationHistoryItem {
  id: string;
  inputRef: string | null;
  feedback: string;
  scores: { overall?: number; verdict?: string; stage?: string };
  createdAt: string;
}

interface QuestionsResponse {
  stage: string;
  questions: string[];
}

const FALLBACK_QUESTIONS = [
  "What evidence shows you have early product-market fit, and which user cohort retains best?",
  "Walk me through your MRR growth over the last 6 months and which single channel drove most of it.",
  "What are your current CAC, LTV, and payback period — and which number are you least confident in?",
];

function verdictVariant(verdict: string): "default" | "secondary" | "destructive" | "outline" {
  if (verdict === "Strong interest") return "default";
  if (verdict === "Pass") return "destructive";
  return "secondary";
}

export function PitchSimulator() {
  const { activeOrg } = useApp();
  const queryClient = useQueryClient();

  const [selectedQuestion, setSelectedQuestion] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [latestResult, setLatestResult] = useState<EvaluationResult | null>(null);
  const [sessionTurns, setSessionTurns] = useState<SessionTurn[]>([]);

  const { data: questionBank } = useQuery({
    queryKey: ["ai", "pitch-simulator", "questions", activeOrg.id, activeOrg.stage],
    enabled: !!activeOrg.id,
    queryFn: () =>
      apiRequest<QuestionsResponse>(
        `/api/v1/ai/pitch-simulator/questions?stage=${encodeURIComponent(activeOrg.stage)}`,
      ),
  });

  const questions =
    questionBank?.questions && questionBank.questions.length > 0
      ? questionBank.questions
      : FALLBACK_QUESTIONS;
  const currentQuestion = selectedQuestion ?? questions[0];

  const { data: history = [] } = useQuery({
    queryKey: ["ai", "pitch-simulator", "history", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<EvaluationHistoryItem[]>("/api/v1/ai/pitch-simulator/history"),
  });

  const evaluateMutation = useMutation({
    mutationFn: () =>
      apiRequest<EvaluationResult>("/api/v1/ai/pitch-simulator/evaluate", {
        method: "POST",
        body: {
          question: currentQuestion,
          answer: answerText.trim(),
          stage: activeOrg.stage,
          sessionHistory: sessionTurns.map((t) => ({
            question: t.question,
            answer: t.answer,
            verdict: t.verdict,
          })),
        },
      }),
    onSuccess: (res) => {
      setLatestResult(res);
      setSessionTurns((prev) => [
        ...prev,
        {
          question: currentQuestion,
          answer: answerText.trim(),
          verdict: res.verdict,
          overall: res.scores.overall,
        },
      ]);
      void queryClient.invalidateQueries({ queryKey: ["ai", "pitch-simulator", "history"] });
      toast.success(`Turn ${res.turnNumber} scored: ${res.scores.overall}/100 (${res.verdict})`);
      if ("speechSynthesis" in window && res.followUpQuestion) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(res.followUpQuestion));
      }
    },
    onError: (err) => toast.error((err as Error).message),
  });

  const speakQuestion = (text: string) => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    } else {
      toast.info("Voice playback is not supported in this browser.");
    }
  };

  const handleToggleVoice = () => {
    if (isRecording) {
      setIsRecording(false);
      return;
    }
    const SpeechRecognitionCtor =
      (window as unknown as { webkitSpeechRecognition?: new () => unknown; SpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition ||
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition;

    if (!SpeechRecognitionCtor) {
      toast.info("Voice input is unavailable in this browser. Please type your answer.");
      return;
    }

    const recognition = new SpeechRecognitionCtor() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: Array<Array<{ transcript: string }>> }) => void;
      onend: () => void;
      start: () => void;
    };
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript ?? "";
      setAnswerText((prev) => `${prev} ${transcript}`.trim());
    };
    recognition.onend = () => setIsRecording(false);
    setIsRecording(true);
    recognition.start();
  };

  const handleNewSession = () => {
    setSessionTurns([]);
    setLatestResult(null);
    setAnswerText("");
    setSelectedQuestion(questions[0] ?? null);
    toast.success("Started new partner interview session");
  };

  const handleNextPreset = () => {
    const idx = questions.indexOf(currentQuestion);
    const next = questions[(idx + 1) % questions.length];
    setSelectedQuestion(next);
    setAnswerText("");
    setLatestResult(null);
  };

  return (
    <div className="p-4 md:px-8 md:py-4 max-w-[1480px] mx-auto lg:h-[calc(100vh-57px)] lg:overflow-hidden flex flex-col gap-3.5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 flex-shrink-0">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <span className="capitalize">{activeOrg.stage} investor interview</span>
            <span className="opacity-40">/</span>
            <span className="font-mono tabular">Turn {sessionTurns.length + 1}</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-[-0.02em] leading-tight">Pitch practice</h1>
          <p className="text-sm text-muted-foreground">
            Multi-turn partner grilling calibrated to your stage with targeted follow-ups and rubric scoring.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleNextPreset}>
            Next question
          </Button>
          <Button variant="outline" size="sm" onClick={handleNewSession} className="gap-1.5">
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.6} />
            New session
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 p-5 flex flex-col gap-3.5 min-h-0 lg:overflow-y-auto bg-card border-border">
          <div className="p-3.5 rounded-xl bg-secondary/50 border border-border flex items-start justify-between gap-3 flex-shrink-0">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">
                {sessionTurns.length > 0 ? "Follow-up investor question" : "Investor question"}
              </p>
              <p className="text-[15px] font-medium leading-snug">{currentQuestion}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => speakQuestion(currentQuestion)}
              aria-label="Read question aloud"
              className="flex-shrink-0"
            >
              <Volume2 className="w-4 h-4" strokeWidth={1.6} />
            </Button>
          </div>

          <div className={`flex flex-col gap-3 ${latestResult ? "flex-shrink-0" : "flex-1 min-h-0"}`}>
            <Textarea
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder="Record with microphone or type your pitch response with ARR, CAC, LTV, retention, and risks"
              className={`${latestResult ? "min-h-[120px]" : "flex-1 min-h-[140px]"} resize-none text-sm leading-relaxed`}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
              <Button type="button" variant="outline" onClick={handleToggleVoice} className="gap-2">
                {isRecording ? (
                  <MicOff className="w-4 h-4 text-destructive" />
                ) : (
                  <Mic className="w-4 h-4" strokeWidth={1.6} />
                )}
                {isRecording ? "Stop mic" : "Speak answer"}
              </Button>

              <Button
                onClick={() => evaluateMutation.mutate()}
                disabled={evaluateMutation.isPending || answerText.trim().length < 5}
                className="gap-2"
              >
                <Send className="w-4 h-4" strokeWidth={1.6} />
                {evaluateMutation.isPending ? "Scoring pitch..." : "Evaluate pitch"}
              </Button>
            </div>
          </div>

          {latestResult && (
            <div className="pt-4 border-t border-border space-y-4 flex-shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium text-sm">
                  Overall score:{" "}
                  <span className="font-mono tabular text-base">{latestResult.scores.overall}/100</span>
                </h3>
                <Badge variant={verdictVariant(latestResult.verdict)}>{latestResult.verdict}</Badge>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(["confidence", "clarity", "traction", "risk"] as const).map((k) => (
                  <div key={k} className="p-3 rounded-lg border border-border bg-secondary/30 space-y-1">
                    <p className="text-xs capitalize text-muted-foreground">{k}</p>
                    <p className="font-mono tabular text-lg font-medium">{latestResult.scores[k]}%</p>
                    <Progress value={latestResult.scores[k]} className="h-1.5" />
                  </div>
                ))}
              </div>

              <p className="text-sm text-muted-foreground">{latestResult.feedback}</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-border bg-secondary/20 space-y-1.5">
                  <p className="font-medium text-success flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Strong points
                  </p>
                  <ul className="space-y-1 text-muted-foreground">
                    {latestResult.strongPoints.map((pt, i) => (
                      <li key={i}>• {pt}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3 rounded-lg border border-border bg-secondary/20 space-y-1.5">
                  <p className="font-medium text-warning flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Missed points
                  </p>
                  <ul className="space-y-1 text-muted-foreground">
                    {latestResult.missedPoints.map((pt, i) => (
                      <li key={i}>• {pt}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-secondary/50 border border-border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span>
                  <strong className="text-foreground">Next follow-up:</strong> {latestResult.followUpQuestion}
                </span>
                <Button
                  size="sm"
                  className="shrink-0"
                  onClick={() => {
                    setSelectedQuestion(latestResult.followUpQuestion);
                    setAnswerText("");
                  }}
                >
                  Answer follow-up
                </Button>
              </div>
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-4 min-h-0 lg:overflow-hidden">
          <Card className="p-4 flex flex-col gap-2.5 min-h-0 flex-[3] overflow-hidden bg-card border-border">
            <div className="flex items-center justify-between flex-shrink-0">
              <h3 className="font-medium text-[13px] text-muted-foreground capitalize">
                {activeOrg.stage} question bank
              </h3>
              <span className="font-mono text-[11px] text-muted-foreground">{questions.length}</span>
            </div>
            <div className="space-y-1.5 flex-1 min-h-0 overflow-y-auto pr-1">
              {questions.map((q) => {
                const isSelected = currentQuestion === q;
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      setSelectedQuestion(q);
                      setAnswerText("");
                      setLatestResult(null);
                    }}
                    className={`w-full text-left text-[12px] leading-snug px-3 py-2 rounded-lg border transition-colors ${
                      isSelected
                        ? "nav-row-active font-medium"
                        : "border-border text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                    }`}
                  >
                    {q}
                  </button>
                );
              })}
            </div>
          </Card>

          <Card className="p-4 flex flex-col gap-2.5 min-h-0 flex-[2] overflow-hidden bg-card border-border">
            <div className="flex items-center justify-between flex-shrink-0">
              <h3 className="font-medium text-[13px] text-muted-foreground">Saved session history</h3>
              <span className="font-mono text-[11px] text-muted-foreground">{history.length}</span>
            </div>
            {history.length === 0 ? (
              <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-border p-4 text-center">
                <p className="text-xs text-muted-foreground">
                  No evaluated sessions yet. Submit an answer to track confidence, clarity, and partner verdicts.
                </p>
              </div>
            ) : (
              <div className="space-y-2 flex-1 min-h-0 overflow-y-auto pr-1">
                {history.map((h) => (
                  <div key={h.id} className="p-3 rounded-lg border border-border bg-secondary/30 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="font-mono tabular text-[11px]">
                        {h.scores?.overall ?? 0}/100
                      </Badge>
                      {h.scores?.verdict ? (
                        <Badge variant={verdictVariant(h.scores.verdict)} className="text-[10px]">
                          {h.scores.verdict}
                        </Badge>
                      ) : (
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {new Date(h.createdAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-medium line-clamp-2">{h.inputRef}</p>
                    <p className="text-[11px] text-muted-foreground line-clamp-2">{h.feedback}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
