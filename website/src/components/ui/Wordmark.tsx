/** WAV|S in the portal's wide wordmark, with the pipe in the accent. */
export function Wordmark({ className = "text-[1.65rem]" }: { className?: string }) {
  return (
    <span className={`font-wordmark leading-none ${className}`}>
      WAV<span className="text-beam">|</span>S
    </span>
  );
}
