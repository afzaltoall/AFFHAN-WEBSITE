-- CreateTable
CREATE TABLE "ProductNotice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" INTEGER NOT NULL,
    "matched" BOOLEAN NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductNotice_userId_sentAt_idx" ON "ProductNotice"("userId", "sentAt" DESC);

-- AddForeignKey
ALTER TABLE "ProductNotice" ADD CONSTRAINT "ProductNotice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "MobileUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
