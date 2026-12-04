-- CreateTable
CREATE TABLE "AppPushDevice" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppPushDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InquiryNotice" (
    "inquiryId" TEXT NOT NULL,
    "toldKey" TEXT NOT NULL,
    "toldAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InquiryNotice_pkey" PRIMARY KEY ("inquiryId")
);

-- CreateIndex
CREATE UNIQUE INDEX "AppPushDevice_token_key" ON "AppPushDevice"("token");

-- CreateIndex
CREATE INDEX "AppPushDevice_userId_idx" ON "AppPushDevice"("userId");

-- CreateIndex
CREATE INDEX "AppPushDevice_sessionId_idx" ON "AppPushDevice"("sessionId");

-- AddForeignKey
ALTER TABLE "AppPushDevice" ADD CONSTRAINT "AppPushDevice_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "MobileSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppPushDevice" ADD CONSTRAINT "AppPushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "MobileUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InquiryNotice" ADD CONSTRAINT "InquiryNotice_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "Inquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

