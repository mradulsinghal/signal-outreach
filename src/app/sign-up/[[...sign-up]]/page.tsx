import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <div className="amber-stage min-h-screen w-full flex flex-col items-center justify-center p-6">
      <div className="amber-curtain-streaks" aria-hidden="true" />
      <div className="relative z-10 flex flex-col items-center gap-6">
        <div className="text-center text-paperWhite">
          <h1 className="v7-heading text-paperWhite mb-2">SignalOutreach</h1>
          <p className="text-[14px] text-paperWhite/85">
            Create your account to launch your 7-engine lead radar.
          </p>
        </div>
        <div className="rounded-[12px] bg-paperWhite border border-onyx p-2">
          <SignUp
            appearance={{
              elements: {
                card: "shadow-none border-0",
                formButtonPrimary:
                  "bg-[#292929] hover:bg-black text-white rounded-[160px]",
              },
            }}
          />
        </div>
      </div>
    </div>
  );
}
