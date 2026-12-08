import { AnimatePresence, motion } from 'framer-motion'

export function Toast({ text }: { text: string | null }) {
  return (
    <AnimatePresence>
      {text && (
        <motion.div className="toast" role="status"
          initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.3 }}>
          {text}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
